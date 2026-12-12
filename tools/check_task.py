#!/usr/bin/env python3
"""과제 파일 검사 + docs/tasks/index.json 갱신.  사용: python3 tools/check_task.py"""
import json, re, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / "docs" / "tasks"
dates, bad = [], 0
for f in sorted(root.glob("task_*.json")):
    t = json.loads(f.read_text(encoding="utf-8"))
    errs = []
    if f.name != "task_%s.json" % t.get("date"): errs.append("파일 이름과 date가 다름")
    if not isinstance(t.get("day"), int): errs.append("day 없음")
    s, test = t.get("study", {}), t.get("test", [])
    old = t.get("day") == 1   # Day 1은 예전 규칙(문장 8, 30문항)으로 만든 파일
    for k, n in (("words_basic", 30), ("words_noraengi", 20), ("sentences", 8 if old else 15), ("grammar", 4)):
        if len(s.get(k, [])) != n: errs.append("%s %d개 (기대 %d)" % (k, len(s.get(k, [])), n))
    small = bool(t.get("reduced"))   # 축소 시험(20문항): 단어 9 / 문법 5 / 영작 4 / LC 2
    total = 30 if old else 20 if small else 40
    if len(test) != total: errs.append("문항 %d개 (기대 %d)" % (len(test), total))
    for w in s.get("words_basic", []) + s.get("words_noraengi", []):
        if not w.get("ex") or not w.get("ex_ko"): errs.append("예문 없음: %s" % w.get("en")); break
    if len({q.get("id") for q in test}) != len(test): errs.append("id 중복")
    for q in test:
        if q.get("type") not in ("word_write", "grammar_choice", "sentence") or not q.get("prompt") or not q.get("answer"):
            errs.append("문항 형식: %s" % q.get("id"))
        if q.get("type") == "grammar_choice":
            c = q.get("choices", [])
            if len(c) != 4 or [x[:2] for x in c] != ["A ", "B ", "C ", "D "] or q["answer"] not in "ABCD" or ("____" not in q["prompt"] and not q.get("lc")):
                errs.append("보기 형식: %s" % q.get("id"))
    if not old:
        lc = s.get("lc") or {}
        if not (3 <= len(lc.get("sentences", [])) <= 5) or not lc.get("steps") or not lc.get("links"): errs.append("LC(study.lc: steps, links, sentences 3~5) 없음")
        lcq = [q for q in test if q.get("lc")]
        blanks = sum(1 for q in lcq if "____" in q.get("prompt", ""))
        need = 2 if small else 4
        if len(lcq) != need: errs.append("LC 확인 문제 %d개 (기대 %d)" % (len(lcq), need))
        elif blanks * 2 != need: errs.append("LC 유형: 의문문 매칭과 스크립트 빈칸을 반반으로")
        want = (9, 5, 4) if small else None
        if want:
            got = tuple(sum(1 for q in test if q.get("type") == k and not q.get("lc")) for k in ("word_write", "grammar_choice", "sentence"))
            if got != want: errs.append("축소 시험 배분 %s (기대 %s)" % (got, want))
    if any(not g.get("words") for g in s.get("grammar", [])): errs.append("문법 단어 뜻(words) 없음")
    if errs: bad += 1; print(f.name, "→", "; ".join(errs))
    else: dates.append(t["date"])
(root / "index.json").write_text(json.dumps({"dates": dates}) + "\n")
print("OK" if not bad else "오류 %d개" % bad, "·", len(dates), "일치 과제")
sys.exit(1 if bad else 0)
