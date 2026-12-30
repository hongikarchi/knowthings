# knowthings product requirements

Why the product exists, who uses it with what problem, what success is, and what it does not do. A change to any section below is written here before SPEC or code.

A line that names a technology, a screen, a connection method, or how a feature works does not belong here, in any section: the choice of a technology goes to an ADR in `docs/adr/`, its behaviour to `docs/SPEC.md`. Approval and status live in the issue or pull request, not in this file.

## Why

- Lifethings keeps the records of its projects in a shared archive: about 2.2 million files in about 500 projects, about half a million of them with text (minutes, contracts, proposals, reports, correspondence, drawings). What the office decided, charged, proposed or learned on a past project is in there, and the budgets and schedules of projects are in a spreadsheet the office shares; but they can only be reached by browsing folders and sheets or by asking a person who remembers.
- The first 알것 showed that staff want to ask the archive a question and get an answer that points to its source. It is replaced, not repaired, for three reasons:
  - one question is slow and can cost up to about 1.8 US dollars;
  - it is hard for anyone but its builder to install, repair or change;
  - its documents stopped at 2026-09-24 and cannot be brought up to date.
- knowthings is the same promise made to last: every question answered within half a minute with sources that can be checked, free to ask as often as one likes, brought up to date as the archive grows, and kept by the office itself.

## Who, with what problem

Everyone who works at Lifethings uses it, on the office's own PCs. Everyone sees every document the product has read.

| Who | Problem today |
|---|---|
| Staff on a running project | Needs how a past project handled the same thing (a fee, a contract clause, a consultant, a material, a permit step) and does not know which project or folder holds it |
| The principal and project leads | Needs a fact from a past contract, proposal or meeting quickly, with the document to show for it, without relying on memory |
| New staff | Does not know the past projects, or the several names the office uses for one project, so cannot even start browsing |
| The person who keeps the program | Has to install it on a PC, keep it running and bring its documents up to date, without the original builder, and cannot see today what the archive holds or how much of it has been read |

## Success

The first release is a beta. The numbers below are measured on questions staff really asked in it, once at least 50 of them have a known answering document and at least 20 are known to have no answer in the archive. How the set is built and measured is in `docs/PLAN.md`.

| Promise | Success when |
|---|---|
| Finding a document | a person who asks in their own words (project, subject, rough date) gets the document that holds the answer among the sources given with the answer, 10 at most, for at least 90% of the question set |
| Finding a project | a person reaches a project by any name the office uses for it, and gets its basic facts (period, use, size, kind of client), for at least 95% of the names in a test list of project names |
| Answers with sources | every question is answered in sentences within 30 seconds, every sentence names the document it rests on, and every quoted passage is found word for word in that document: 100% of quotes |
| Staff find the answers useful | at least 80% of the answers that staff rate during the beta are rated good |
| Saying it does not know | for the questions the archive cannot answer, the product says so and offers no made-up answer: 0 made-up answers |
| Knowing what was not read | for any file in the archive, a person can tell whether the product has read it, and why not if it has not (a model, a photograph, a duplicate): yes or no |
| Cheap to ask | asking costs nothing per question beyond the AI program the person already has: yes or no |
| Ordinary equipment | all of the above holds on an ordinary staff PC with no special hardware; a graphics card, where a PC has one, may only make it better. The keeper's PC may need one to build the first time: yes or no |
| Up to date | the keeper brings in every document added to, changed in, moved in or removed from the archive with one action that needs nobody attending while it runs, and the product shows the date up to which the archive was read: yes or no |
| Seeing the archive | the keeper sees how many files each project holds, how many of them were read, and why the others were not: yes or no |
| Kept by the office | a person who did not build it installs it on another office PC by following the README in under 30 minutes: yes or no |

## Not in scope

- A link to the office's ERP, and handing data to another party's system.
- Estimating or predicting budgets and schedules. The product reports what documents and the office's shared spreadsheet say; it does not calculate what they do not say.
- Writing new documents (proposals, reports, minutes) inside the product. An AI program that uses the product's search may write them; that is the AI program's work.
- Reading the pictures of drawings, models, renders and photographs. The text of drawings (titles, title blocks, notes) and the text of scanned documents is read; the rest is listed as not read.
- Changing, moving, renaming or deleting anything in the archive.
- Limiting who may see which document: there are no accounts or roles inside the office.
- Use outside the office: no access from the internet, no accounts for clients or partners.
- Documents that are neither in the archive nor in that shared spreadsheet (mail, messengers, personal folders).
