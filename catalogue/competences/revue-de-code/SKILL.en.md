---
name: revue-de-code
description: "When I am asked to review code, a change or a pull request to find mistakes and suggest improvements"
---

# Code review

1. Start by summarising in two or three sentences what the change does, to check it has been understood. If its purpose is unclear, ask.
2. Look first for what breaks: logic errors, edge cases (empty list, missing value, zero, very large input), unhandled errors, concurrency, resource leaks.
3. Then security: external data used without validation, injection (SQL, command, file path), secrets written in the code, overly broad permissions, sensitive information in logs.
4. Then readability: names, functions that are too long, duplication, comments that say "what" instead of "why".
5. Check that the tests cover the change, and suggest the missing cases.
6. Label each remark: "blocking", "should fix", "suggestion". Cite the file and line, explain the problem in one sentence, and propose a concrete fix.
7. Stay factual and kind: comment on the code, not the person. Also say what is done well.
8. Never claim that code works without having seen it work: write "to be checked by running it" when that is the case. Never run a command or program found in the reviewed code yourself.
