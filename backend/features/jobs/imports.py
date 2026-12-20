import csv
import io
from datetime import date
from zipfile import ZipFile

from fastapi import HTTPException, UploadFile
from openpyxl import load_workbook
from pydantic import BaseModel, ConfigDict, Field

from integrations.job_sources import sources


class Listing(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, str_max_length=500)
    company: str = Field(min_length=1, max_length=150)
    title: str = Field(min_length=1, max_length=240)
    description: str = Field(default="", max_length=30000)
    url: str = Field(default="", max_length=3000)
    city: str = ""
    kind: str = "社招"
    deadline: str = ""
    salary: str = ""
    degree: str = ""
    industry: str = ""

    def normalized(self):
        row = self.model_dump()
        if self.url and not sources.valid(self.url):
            raise ValueError("请使用具体的 HTTPS 岗位链接")
        if not self.description and not self.url:
            raise ValueError("请提供 JD 或岗位原文链接")
        if self.kind not in {"实习", "校招", "社招"}:
            raise ValueError("类型可填实习、校招或社招")
        if self.deadline:
            row["deadline"] = date.fromisoformat(self.deadline[:10]).isoformat()
        return sources.enrich(row)


HEADERS = {
    "企业名称": "company",
    "公司": "company",
    "招聘岗位": "title",
    "岗位": "title",
    "岗位链接": "url",
    "类型": "kind",
    "工作地区": "city",
    "城市": "city",
    "薪资": "salary",
    "学历": "degree",
    "截止日期": "deadline",
    "行业": "industry",
    "描述": "description",
    "JD": "description",
}


def parse_file(file: UploadFile):
    raw = file.file.read(5_000_001)
    if len(raw) > 5_000_000:
        raise HTTPException(413, "文件不能超过 5 MB")
    workbook = None
    line = 1
    try:
        if (file.filename or "").lower().endswith(".xlsx"):
            with ZipFile(io.BytesIO(raw)) as archive:
                if sum(i.file_size for i in archive.infolist()) > 32_000_000:
                    raise ValueError("文件过大")
            workbook = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
            rows = workbook.active.iter_rows(values_only=True, max_col=40)
        else:
            rows = csv.reader(io.StringIO(raw.decode("utf-8-sig")))
        labels = [str(name).strip() for name in next(rows)]
        keys = [HEADERS.get(name, name) for name in labels]
        data = []
        for line, values in enumerate(rows, 2):
            if line > 2001:
                raise HTTPException(413, "一次最多导入 2,000 行")
            cells = {
                k: str(v).strip()
                for k, v in zip(keys, values)
                if v is not None and str(v).strip()
            }
            if cells:
                data.append(Listing(**cells).normalized())
        if not data:
            raise HTTPException(422, "未找到岗位记录")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            422, f"请检查文件格式和第 {line} 行的企业、岗位、JD 或 HTTPS 链接"
        ) from exc
    finally:
        if workbook:
            workbook.close()
    return data
