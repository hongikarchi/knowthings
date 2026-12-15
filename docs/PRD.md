# knowthings product requirements

Why the product exists, who uses it with what problem, what success is, and what it does not do. A change to any section below is written here before SPEC or code.

A line that names a technology, a screen, a connection method, or how a feature works does not belong here, in any section: the choice of a technology goes to an ADR in `docs/adr/`, its behaviour to `docs/SPEC.md`. Approval and status live in the issue or pull request, not in this file.

## Why

- Lifethings keeps the records of its projects in a shared archive: about 130,000 files in about 500 projects (minutes, contracts, proposals, reports, correspondence). What the office decided, charged, proposed or learned on a past project is in there, but it can only be reached by browsing folders or by asking a person who remembers.
- The first 알것 showed that staff want to ask the archive a question and get an answer that points to its source. It is replaced, not repaired, for three reasons:
  - one question is slow and can cost up to about 1.8 US dollars;
  - it is hard for anyone but its builder to install, repair or change;
  - its documents stopped at 2026-09-24 and cannot be brought up to date.
- knowthings is the same promise made to last: the archive found in seconds, answers with sources that can be checked, cheap enough to ask freely, and kept by the office itself.

## Who, with what problem

Everyone who works at Lifethings uses it, on the office's own PCs.

| Who | Problem today |
|---|---|
| Staff on a running project | Needs how a past project handled the same thing (a fee, a contract clause, a consultant, a material, a permit step) and does not know which project or folder holds it |
| The principal and project leads | Needs a fact from a past contract, proposal or meeting quickly, with the document to show for it, without relying on memory |
| New staff | Does not know the past projects, or the several names the office uses for one project, so cannot even start browsing |
| The person who keeps the program | Has to install it on a PC, keep it running and bring its documents up to date, without the original builder |

## Success

The numbers below are measured on a fixed question set agreed with the office: at least 50 questions staff really ask, each with the documents that answer it, and at least 20 questions the archive cannot answer.

| Promise | Success when |
|---|---|
| Finding a document | a person who describes a document in their own words (project, subject, rough date) has it among the first 10 results for at least 90% of the question set, and the results arrive in under 2 seconds |
| Finding a project | a person reaches a project by any name the office uses for it, and gets its basic facts (period, use, size, kind of client), for at least 95% of the names in a test list of project names |
| Answers with sources | a question is answered in sentences within 30 seconds, every sentence names the document it rests on, and every quoted passage is found word for word in that document: 100% of quotes |
| Saying it does not know | for the questions the archive cannot answer, the product says so and offers no made-up answer: 0 made-up answers |
| Knowing what was not read | for any file in the archive, a person can tell whether the product has read it, and why not if it has not (a drawing, a scan without text, a duplicate): yes or no |
| Restricted documents | no passage of a document the office has marked restricted appears in a result or an answer for a person who may not see it: 0 cases in a test of the restricted documents |
| Cheap to ask | finding documents costs nothing per search, and an answer in sentences costs under 300 won on average and never more than 1,000 won |
| Ordinary equipment | all of the above holds on an ordinary office PC with no special hardware: yes or no |
| Up to date | a document added to the archive can be found within 31 days |
| Kept by the office | a person who did not build it installs it on another office PC by following the README in under 30 minutes: yes or no |

## Not in scope

- A link to the office's ERP, and handing data to another party's system.
- Estimating or predicting budgets and schedules. The product reports what documents say; it does not calculate what they do not say.
- Writing new documents (proposals, reports, minutes) from the archive.
- Reading the content of drawings, models, images and scans without text. They are listed as not read, not searched.
- Changing, moving, renaming or deleting anything in the archive.
- Use outside the office: no access from the internet, no accounts for clients or partners.
- Documents that are not in the archive (mail, messengers, personal folders).
