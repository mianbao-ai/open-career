def test_health_and_skills(client, tmp_path):
    assert (tmp_path / "data" / "resumes.sqlite").is_file()
    assert client.get("/health").json() == {"status": "ok"}
    skills = client.get("/api/resume-agent/skills")
    assert skills.status_code == 200
    assert isinstance(skills.json(), list)
