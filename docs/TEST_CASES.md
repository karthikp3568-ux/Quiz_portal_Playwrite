# Test Cases

288 automated test cases. The IDs match the test names in `tests/specs` and `tests/unit`.

The 23 unit tests run without a browser. The 104 API, server, "Run tests" page and accessibility tests run once,
in Chromium. The other 161 run in Chromium, Firefox, WebKit and on a mobile screen. That makes 771 test runs in
total.

Techniques: **EP** = equivalence partitioning, **BVA** = boundary value analysis, **ST** = state transition,
**UC** = use case, **SEC** = security, **ERR** = failure handling.

The teacher's **Run tests** page reads the last column of these tables: its button for a technique, such as
"Boundary value analysis", runs every test case marked with it. Tags pick two more sets: `@smoke` marks 8 smoke
tests, one for each main part of the portal, and `@demo` marks the 5 acceptance tests of the live demo.

## Login (`login.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-LOGIN-01 | Sign in with a valid email and password | Dashboard opens and shows the student's name | UC |
| TC-LOGIN-02 | Sign in with a wrong password | "Incorrect email or password." | EP |
| TC-LOGIN-03 | Sign in with an unregistered email | Same message as a wrong password | EP, SEC |
| TC-LOGIN-04 | Leave the email empty | "Enter your email and password." | EP |
| TC-LOGIN-05 | Leave the password empty | "Enter your email and password." | EP |
| TC-LOGIN-06 | Sign out, then open the dashboard | Login page is shown | ST |
| TC-LOGIN-07 | Open the dashboard while signed out | Redirected to login | SEC |
| TC-LOGIN-08 | Open a shared exam link while signed out, then sign in | Login first, then back to the exam's start screen | SEC, UC |
| TC-LOGIN-09 | Open a result while signed out | Redirected to login, with the address kept in `?next=` | SEC |
| TC-LOGIN-10 | Sign in when the page script failed to load | Password does not appear in the URL | SEC |
| TC-LOGIN-11 | Open the login or registration page while signed in | Redirected to the dashboard | ST |
| TC-LOGIN-12 | Click the demo student button | Dashboard opens | UC |
| TC-LOGIN-13 | Click the demo teacher button | Teacher panel opens | UC |
| TC-LOGIN-14 | Show and hide the password | The password becomes readable and hidden again | UC |
| TC-LOGIN-15 | Double-click **Sign in** | Only one request is sent | ERR |
| TC-LOGIN-16 | Sign in without a connection | Clear message, and the button works again | ERR |
| TC-LOGIN-17 | The server replies with an HTML error page | Clear message instead of a script error | ERR |
| TC-LOGIN-18 | Open the login page | "Forgot your password? Ask your teacher." | UC |
| TC-LOGIN-19 | Open a shared exam link without an account, register, then sign in | The exam's start screen opens | UC |

## Registration (`register.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-REG-01 | Register with valid details, then sign in | Account is created and the dashboard opens | UC |
| TC-REG-02 | Register an email that already exists | "An account with this email already exists." | EP |
| TC-REG-03 | Leave the name empty | "Enter your full name." | EP |
| TC-REG-04 | Enter only spaces as the name | "Enter your full name." | EP |
| TC-REG-05 | Enter an email without @ | "Enter a valid email address." | EP |
| TC-REG-06 | Enter an email without a domain | "Enter a valid email address." | EP |
| TC-REG-07 | Enter two different passwords | "Passwords do not match." | EP |
| TC-REG-08 | Use a 7-character password | "Password must be at least 8 characters." | BVA |
| TC-REG-09 | Use an 8-character password | Account is created | BVA |
| TC-REG-10 | Use a 129-character password | "Password must be at most 128 characters." | BVA, SEC |
| TC-REG-11 | Register when the page script failed to load | Password does not appear in the URL | SEC |
| TC-REG-12 | Use a 128-character password | Account is created | BVA |
| TC-REG-13 | Double-click **Create account** | Only one request is sent | ERR |

## Dashboard (`dashboard.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-DASH-01 | Open the dashboard | Every quiz shows its questions, duration, pass mark and attempts | UC |
| TC-DASH-02 | Start, leave, resume and submit an exam | Link changes: Start exam, Resume exam, View result; each goes through the start screen | ST |
| TC-DASH-03 | Register with HTML code as the name | The code is shown as plain text and does not run | SEC |
| TC-DASH-04 | Search by title, then for something unknown | One match, then "No quizzes match your search." | EP |
| TC-DASH-05 | Filter by status | Only quizzes with that status are shown | EP |
| TC-DASH-06 | Retake a quiz that allows two attempts | One retake is possible, then the link is gone | ST, BVA |
| TC-DASH-07 | Open an old result from the attempt history | The old result opens | UC |
| TC-DASH-08 | A quiz that opens tomorrow, one that closed yesterday, a running exam | "Opens ..." and "Closed" without a Start link; "4 minutes left" | BVA, ST |
| TC-DASH-09 | Open a 10-minute quiz that closes in 5.5 minutes | The card and the start screen say 5 minutes, and the timer agrees | BVA |
| TC-DASH-10 | Fail a quiz with 1 of 3, then the teacher removes a question | Still "Not passed" with 33.3% | EP |
| TC-DASH-11 | Open the dashboard when every open quiz is done and two exams open later | The exam that opens first is shown, not "You are all caught up" | ST |

## Taking an exam (`exam.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-EXAM-01 | Open an exam | Question 1 is shown with nothing selected | UC |
| TC-EXAM-02 | Go to the first and the last question | Previous is off on the first; on the last, **Submit exam** takes the place of Next | BVA |
| TC-EXAM-03 | Answer, go to Next, come back | The answer is still selected | UC |
| TC-EXAM-04 | Select a second option | Only the new option is selected | UC |
| TC-EXAM-05 | Jump with the palette and answer | Question opens and its status becomes "answered" | ST |
| TC-EXAM-06 | Mark and unmark a question for review | The palette shows and clears the mark | ST |
| TC-EXAM-07 | Refresh the page after answering | The answer is kept | UC |
| TC-EXAM-08 | Open the submit dialog and cancel | Shows answered, unanswered and marked counts | UC |
| TC-EXAM-09 | Reopen an exam after submitting it | The result opens, not the exam | ST |
| TC-EXAM-10 | Press **Start now** on a slow connection | Buttons stay off until the exam has loaded | ERR |
| TC-EXAM-11 | Mark a question for review and refresh | The mark is kept | ST |
| TC-EXAM-12 | Clear an answer and refresh | The answer stays cleared | ST |
| TC-EXAM-13 | Choose an answer while offline, then go online | The choice stays, "Not saved yet: question 1", then it is sent and saved | ERR |
| TC-EXAM-14 | Submitting fails, then is repeated | The exam stays open, and the second try works | ERR |
| TC-EXAM-15 | Double-click **Yes, submit** on a slow connection | Everything is off and only one request is sent | ERR |
| TC-EXAM-16 | Submit in one tab, answer in another | The second tab opens the result | ST, ERR |
| TC-EXAM-17 | Choose and remove options in a "choose many" question | The right options are kept after a refresh | UC |
| TC-EXAM-18 | Type an answer, then only spaces | The answer is kept; spaces count as unanswered | UC, EP |
| TC-EXAM-19 | A typed answer fails to save | The text stays and is sent again on submit | ERR |
| TC-EXAM-20 | Type an answer and submit at once | The answer is counted; capitals and spaces are ignored | ERR, EP |
| TC-EXAM-21 | Open a shared exam link | Start screen with the rules; no attempt is used and no timer runs before **Start now** | ST |
| TC-EXAM-22 | Leave a running exam and open it again | "Your exam is running" and "Resume, 04:12 left", and that time goes on | ST |
| TC-EXAM-23 | Move the computer clock one hour forward | The timer moves one second, and the exam stays open | ERR |
| TC-EXAM-24 | Go to question 3 and refresh | Question 3 is still open | UC |
| TC-EXAM-25 | Type for 3 seconds without a pause | Saved at least twice while typing | BVA |
| TC-EXAM-26 | The session ends, then an answer is chosen | The page stays, keeps the choice and says the session ended | ERR |
| TC-EXAM-27 | Answer in a second tab, then submit in the first | The dialog counts the answers saved in the other tab | ST |
| TC-EXAM-28 | A question with a line break and a 300-letter word, on a 375-pixel screen | The line break shows, nothing is wider than the screen, no autocorrect in short answers | UC |
| TC-EXAM-29 | Leave the exam page and come back, refresh, then leave and resume | 1 time, not counted, 2 times; the student is told that the teacher sees it | ST |
| TC-EXAM-30 | Answer without a connection, and reconnect after the time ran out | The saved answer counts; "1 answer did not reach the server in time and is not counted." | ERR |
| TC-EXAM-31 | Start the exam, leave full screen, then press **Back to the exam** | Questions are hidden outside full screen, the time keeps running, the answers are still there, and it counts as leaving | SEC, ST |
| TC-EXAM-32 | Copy, cut, paste, drag, drop, right-click, select all and print during the exam; type an answer | All off with a message; the question cannot be selected or printed; typing works | SEC |
| TC-EXAM-33 | Use a window beside the exam, then leave full screen for another app | Each absence counts once, although the browser sends several signals | SEC, ST |
| TC-EXAM-34 | Take the exam in a browser without full screen (Safari on an iPhone) | The exam works without it | ERR |
| TC-EXAM-35 | Choose an answer that cannot be saved, then refresh | The answer is still chosen, is saved and counts | ERR |
| TC-EXAM-36 | The same, but the student gives another answer on a second computer before the refresh | The newer answer stays | ERR, ST |
| TC-EXAM-37 | Wait on the start screen until the exam opens | It counts down, and **Start now** appears at 00:00 without a refresh | ST |
| TC-EXAM-38 | The same, but the teacher opens the exam early | **Start now** appears within 30 seconds | ST |
| TC-EXAM-39 | Take the exam with only the keyboard: Enter, a letter, Enter | The exam starts, the option is chosen, the next question opens | UC |
| TC-EXAM-40 | On a slow connection choose one answer, quickly another, then refresh | The newest answer is chosen and saved | ERR |
| TC-EXAM-41 | Wait for an exam that the teacher then unpublishes | "This quiz is not available any more. Ask your teacher." | ST |
| TC-EXAM-42 | Let the time run out on the start screen, with another try left | The result opens, and no try is used up | ST |
| TC-EXAM-43 | Open another page in the same tab, go back and refresh | "You left the exam page 1 time" | SEC, ST |
| TC-EXAM-44 | The teacher gives 5 more minutes during the exam | The clock and a message say so within 10 seconds | ST |
| TC-EXAM-45 | The same, in the last seconds, before the page has heard of it | The exam goes on after 00:00 | BVA, ST |
| TC-EXAM-46 | The same, while the student has no connection | The exam goes on when the connection is back | ERR, ST |

## Exam timer (`timer.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-TIME-01 | Let 30 seconds pass | The timer drops by exactly 30 seconds | UC |
| TC-TIME-02 | Reach 01:01, then 01:00 | The warning appears at 01:00 and not before | BVA |
| TC-TIME-03 | Answer 3 questions and let time run out | The exam submits itself and scores 3 / 5 | ST |
| TC-TIME-04 | Close the browser and let time run out | The server submits the saved answers | ST |
| TC-TIME-05 | Type an answer when the timer shows 00:01 | The answer counts, and the result says that time ran out | BVA |
| TC-TIME-06 | Let the time run out without a connection | A calm message, everything is off, and the result opens when the connection is back | ERR |
| TC-TIME-07 | Let the time run out while signed out | Login first, then the result | ERR, ST |

## Results (`result.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-RES-01 | 0 of 5 correct | 0%, Fail | BVA |
| TC-RES-02 | 2 of 5 correct (just below the pass mark) | 40%, Fail | BVA |
| TC-RES-03 | 3 of 5 correct (exactly the pass mark) | 60%, Pass | BVA |
| TC-RES-04 | 5 of 5 correct | 100%, Pass | BVA |
| TC-RES-05 | One correct, one wrong, three unanswered | The review shows each status, the correct answers and why | EP |
| TC-RES-06 | Open an unknown result | Error is shown, without an empty review | ERR |
| TC-RES-07 | Choose all, then only some of the correct options | Only the complete answer counts | EP |
| TC-RES-08 | Open the result while a retake is left, then after it | Correct answers are hidden, then shown | ST, SEC |
| TC-RES-09 | Click **Print or save as PDF** | The print window opens, without buttons on the page | UC |
| TC-RES-10 | 2 of 3 correct with a pass mark of 67% and a closing time | "66.7%", Fail, the student's name, "Correct answers appear on ..." | BVA |

## Practice (`practice.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-PRAC-01 | Miss 2 of 5 questions, then practise them from the result | Only those 2 are asked, each with its correct answer and reason; the result stays 3 / 5 | UC |
| TC-PRAC-02 | Open the result while the answers are still hidden, and one with full marks | No practice button; the address itself is refused | SEC, ST |
| TC-PRAC-03 | Practise a short answer with the keyboard, first without an answer | "Give an answer first.", then "Right!" for " WATER " | EP |

## Teacher panel (`teacher.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-TEACH-01 | Create a quiz with every question type | A student can take it and gets full marks | UC |
| TC-TEACH-02 | Publish a question without a correct option, then save it as a draft | Publishing is stopped at question 1; the draft is saved | EP |
| TC-TEACH-03 | Rename a quiz and remove a question | The other questions stay as they were | UC |
| TC-TEACH-04 | Create a draft, then publish it | Students see it only after publishing | ST |
| TC-TEACH-05 | Delete an unused quiz, then one a student has taken | The first is deleted after asking; the second is refused with "Unpublish it instead", and the result is kept | ST |
| TC-TEACH-06 | Open the results of a quiz | Correct statistics, and each student's answers open | UC |
| TC-TEACH-07 | Copy a question from the question bank | The question is added with its correct answer | UC |
| TC-TEACH-08 | A student opens the teacher panel | Redirected to the dashboard | SEC |
| TC-TEACH-09 | A student opens the quiz editor | Redirected to the dashboard | SEC |
| TC-TEACH-10 | A student opens the quiz results | Redirected to the dashboard | SEC |
| TC-TEACH-11 | Publish a draft from the quiz list | Students see it | ST |
| TC-TEACH-12 | Duplicate a quiz with an opening time | A draft "... (copy)" without times opens in the editor | UC |
| TC-TEACH-13 | Preview a draft and submit | "This was a preview"; the results still say 0 submissions | UC, SEC |
| TC-TEACH-14 | Set an opening and a closing time | Saved and shown again; the list says "Opens ..." | UC |
| TC-TEACH-15 | Save the same quiz from two windows | The second save gets "This quiz was changed in another window..." | ST |
| TC-TEACH-16 | Fix a wrong answer key in the editor | "Mark 1 result again" turns 50% into 100% | UC |
| TC-TEACH-17 | The session ends while writing a quiz | The work stays and the page says what to do | ERR |
| TC-TEACH-18 | The server names question 3 in an error (reply replaced with `page.route`) | Question 3 gets the focus | ERR |
| TC-TEACH-19 | One student passed, one failed, one is writing | The filter shows each status, and "Not taken" for the rest | EP |
| TC-TEACH-20 | **Allow another try** for one of two students | Only that student can retake | UC |
| TC-TEACH-21 | Three students choose the same wrong option | "3: 3" and "Check the answer key" | UC |
| TC-TEACH-22 | Download the CSV with a student called `=1+1` | UTF-8 mark, names, and `'=1+1` | SEC |
| TC-TEACH-23 | Fix the key, follow the warning on the teacher panel, then **Mark again** | The average becomes 100% | UC |
| TC-TEACH-24 | Copy the link of a quiz, also when the browser blocks copying | The link is copied, or shown in the message; a draft has no button | UC, ERR |
| TC-TEACH-25 | A student leaves the exam twice | The quiz results show "2 times" | UC |
| TC-TEACH-26 | Open a quiz in the editor on a slow connection, then publish it | The form appears only after the quiz has loaded, so no change is lost | ERR |
| TC-TEACH-27 | A student who passed starts another try | "1 of 1 student passed (100%)" | ST |
| TC-TEACH-28 | Paste two questions, one with an unclear answer | The first shows "Answer: Paris", the second "Mark the correct option."; both are added | UC, ERR |
| TC-TEACH-29 | Watch the results page while a student answers and submits | "Writing now" follows within 5 seconds, without a refresh and without moving the focus | UC |
| TC-TEACH-30 | Let a quiz close before it opens, then set a closing time in the past and correct the key | The first is named as a problem; the second is only a note, and saving works | EP, ST |
| TC-TEACH-31 | Click **Give everyone 5 more minutes** while a student is writing | "1 student got 5 more minutes.", and the server's time is longer | UC |
| TC-TEACH-32 | Save a draft, then publish it | The link for the students is offered only after publishing, and it is copied | UC, ST |
| TC-TEACH-33 | Edit a quiz while its preview is open in another tab | The preview goes on | ST |

## Students (`students.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-STU-01 | Open Students from the teacher panel and search | The student is listed; a demo account has no reset button | UC |
| TC-STU-02 | Reset a student's password | A temporary password is shown once; the old one fails and the new one works | SEC |
| TC-STU-03 | Download all marks | One file: a row for each student, a column for each quiz, "Not taken" where there is no mark | UC |
| TC-STU-04 | Reset the password of one student, then open the dialog for another | The dialog starts again with "Reset password?" | ST |

## Account (`account.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-ACC-01 | Change the password while signed in on another device | The other session ends; the old password fails, the new one works | SEC, ST |
| TC-ACC-02 | Enter a wrong current password | "Your current password is not correct." | EP |
| TC-ACC-03 | Open the page as a demo teacher | A plain explanation instead of the form | UC |

## Teacher and student together (`workflow.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-FLOW-01 | A teacher creates a quiz, a student takes it in another window, the teacher opens the results | The quiz reaches the student, and the teacher sees the student's result | UC |

## Dark mode (`theme.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-THEME-01 | Turn on dark mode and open another page | Dark mode stays on | ST |
| TC-THEME-02 | Open the portal on a device set to dark | The portal starts in dark mode | UC |

## Test report page (`report.spec.js`)

The page "How this portal is tested" shows the results of the last full `npm test`.

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-REPORT-01 | Click the link on the login page while signed out | The page opens | UC |
| TC-REPORT-02 | Open the page after a run with one failed test | Correct totals, time and results by browser | UC |
| TC-REPORT-03 | Look at the features of that run | Failed features are open and name the browser; HTML in a title is shown as text | EP, SEC |
| TC-REPORT-04 | Open the page before the first full run | "No full test run yet.", and the rest of the page works | ERR |
| TC-REPORT-05 | Open it on a wide screen in light mode | It fits the screen, and axe finds no problems | UC |
| TC-REPORT-06 | Open it on a 360-pixel screen in dark mode | It fits the screen, and axe finds no problems | BVA |
| TC-REPORT-07 | Finish a full run | The reporter saves exactly the data that the page reads | UC |
| TC-REPORT-08 | Run only some tests | The last full result is kept | EP |
| TC-REPORT-09 | Stop a run early | The last full result is kept | ERR |

## API rules (`api.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-API-01 | Request the quizzes while signed out | 401 | SEC |
| TC-API-02 | Read the exam data sent to the browser | It does not contain the correct answers | SEC |
| TC-API-03 | Request a result before submitting | 409 | ST |
| TC-API-04 | Request another student's result | 404 | SEC |
| TC-API-05 | Change an answer or submit again after submitting | 409, and the score does not change | ST, SEC |
| TC-API-06 | Save option -1 | 400 | BVA |
| TC-API-07 | Save an option one above the last | 400 | BVA |
| TC-API-08 | Save an answer to an unknown question | 400 | EP |
| TC-API-09 | Save a number sent as text | 400 | EP |
| TC-API-10 | Clear a correct answer and submit | The answer is not counted | ST |
| TC-API-11 | Save an invalid review mark | 400 | EP |
| TC-API-12 | Send malformed JSON or use an unknown address | JSON errors 400 and 404 | EP |
| TC-API-13 | Save option 1.5 | 400 | EP |
| TC-API-14 | Save a list for a "choose one" question | 400 | EP |
| TC-API-15 | Save the same option twice | 400 | EP |
| TC-API-16 | Save a typed answer of 201 characters | 400 | BVA |
| TC-API-17 | Submit with a false "time ran out" | It is ignored | SEC |
| TC-API-18 | Answer and submit after the deadline | 409, and only answers saved in time count | BVA, SEC |
| TC-API-19 | Start more attempts than allowed | 409 | BVA |
| TC-API-20 | Read an old result during a retake | Correct answers are hidden until the retake ends | SEC |
| TC-API-21 | Take a quiz in random order | The order differs, stays on resume, and is graded correctly | UC |
| TC-API-22 | A teacher edits a quiz during an exam | The running exam does not change | ST |
| TC-API-23 | Score 66.67% with a 67% pass mark | "66.7%", Fail | BVA |
| TC-API-24 | Send a change from another website | 403 | SEC |
| TC-API-25 | Enter ten wrong passwords, then the right one | 429 | BVA, SEC |
| TC-API-26 | Use the teacher API as a student | 403 | SEC |
| TC-API-27 | Register with the role "teacher" | The account is a student account | SEC |
| TC-API-28 | Use an old session after signing out | 401 | SEC |
| TC-API-29 | Register with no body | JSON error 400 | EP |
| TC-API-30 | Register with a list | JSON error 400 | EP |
| TC-API-31 | Register with values of the wrong type | JSON error 400 | EP |
| TC-API-32 | Register with more than 300 KB | JSON error 413 | BVA |
| TC-API-33 | Create a quiz with an empty title | 400 | EP |
| TC-API-34 | Create a quiz of 0 minutes | 400 | BVA |
| TC-API-35 | Create a quiz of 181 minutes | 400 | BVA |
| TC-API-36 | Create a quiz with a pass mark of 101% | 400 | BVA |
| TC-API-37 | Create a quiz that allows 0 attempts | 400 | BVA |
| TC-API-38 | Publish a quiz without questions | 400 | BVA |
| TC-API-39 | Create a question with one option | 400 | BVA |
| TC-API-40 | Create a question with two equal options | 400 | EP |
| TC-API-41 | Set a correct option that does not exist | 400 | BVA |
| TC-API-42 | Use an unknown question type | 400 | EP |
| TC-API-43 | Read API replies and a page | `Cache-Control: no-store` | SEC |
| TC-API-44 | Use a session with one hour left | Extended to 24 hours, saved once, not on every request | ST |
| TC-API-45 | Register with only invisible characters as the name | "Enter your full name." | EP |
| TC-API-46 | Change the password | Other sessions end; old password fails, new one works | SEC, ST |
| TC-API-47 | Ten wrong current passwords; a demo account | 429; demo gets 403 | BVA, SEC |
| TC-API-48 | 1 of 3; 17 of 21 with a pass mark of 81% | 33.3%; 80.9% and Fail, never "81%, Fail" | BVA |
| TC-API-49 | Type a curly apostrophe and another form of "é" | Counted as correct | EP |
| TC-API-50 | Read one quiz card before, during and after an exam | All fields; 404 for drafts and unknown quizzes | ST |
| TC-API-51 | Opened a minute ago, opens tomorrow, closed yesterday, closes in 2 minutes | open; 403; 403; exam ends at closing | BVA, ST |
| TC-API-52 | Read a result before and after the closing time | Answers hidden with `answersFrom`, then shown | ST, SEC |
| TC-API-53 | Unpublish while a student has a try left | Answers stay hidden | SEC |
| TC-API-54 | Give one student another try | That student can retake, another cannot | UC |
| TC-API-55 | Lower the limit below the tries used; give 11 extra tries | Never "3 of 1"; the 11th is refused (409) | BVA |
| TC-API-56 | A student calls every new teacher route | 403 | SEC |
| TC-API-57 | A teacher writes to a student's exam | 403; reading the result works | SEC |
| TC-API-58 | Preview a draft, resume, change the quiz, preview again | Not in any statistics; old previews are deleted | ST |
| TC-API-59 | Save an unfinished draft, then preview or publish it | Saved; 400 with the question number | EP |
| TC-API-60 | Save with an old or missing version | 409, and the newer save is kept | ST |
| TC-API-61 | Fix a wrong answer key and mark again | 50% becomes 100%; the correct answer shown is fixed | UC |
| TC-API-62 | Mark again with random order | Options matched by text, every exam fixed | UC |
| TC-API-63 | Mark again after a type change or a new correct option | The question is left alone | EP |
| TC-API-64 | Publish an unfinished draft, unpublish, copy | 400; works; draft "... (copy)" without times | UC |
| TC-API-65 | Delete a quiz a student has started | 409 "Unpublish it instead" | ST |
| TC-API-66 | One student 0% then 100%, another 50% | 3 submissions, 2 students, average 75%, pass rate 100% | EP |
| TC-API-67 | Open the question bank | Unfinished questions are left out | EP |
| TC-API-68 | Six students answer; one writes; one does not start | Counts per choice, "check key", every student's status | UC |
| TC-API-69 | List students; reset a password | Old password and sessions end; temporary one works | SEC |
| TC-API-70 | Signed out, open an exam link; `next` with `//evil.example`, `/\evil.example` | Back to the link; foreign hosts go home | SEC |
| TC-API-71 | A teacher opens the exam page; a wrong address | 200; 404 page | UC |
| TC-API-72 | Ask for practice before and after the closing time; send bad answers; try as another student | 403, then questions without the key; 400; 404; the score stays the same | SEC, ST |
| TC-API-73 | Report leaving the exam as the student, as a teacher, and after submitting | Counted; 403; 409 | SEC, ST |
| TC-API-74 | Ask for all marks after two attempts with 100% and 50% | 100, empty for a quiz not taken, and no draft | EP |
| TC-API-75 | Give another try for a closed quiz, for an unpublished one, then for an open one | 409 with the reason, twice, then 201 | ST |
| TC-API-76 | Sign in on two computers, start the exam on one, then sign in on a third | The start ends the other sign-in; the third takes over with the same answers; after the exam several sign-ins work again | SEC, ST |
| TC-API-77 | Send 20 wrong passwords at the same moment | Exactly 10 are checked (401); the other 10 get 429 | SEC, BVA |
| TC-API-78 | Register the same email twice at the same moment | One account: 201 and 409 | SEC, ERR |
| TC-API-79 | Move the closing time forward while another student is writing | The correct answers stay hidden until that student has finished | SEC, ST |
| TC-API-80 | Give extra time with a submitted exam, a preview, a running exam and another quiz; then as a student | Only the running exam of this quiz gets 5 minutes; 409 if nobody is writing; 403 for a student | EP, SEC |

## Server (`server.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-SRV-01 | Restart the portal during an exam | The account, session and answers are still there | ERR |
| TC-SRV-02 | Run in production mode | Secure cookies, a teacher from the settings, no demo accounts, no Run tests page | SEC |
| TC-SRV-03 | Five right sign-ins, three wrong (limit 3) | Right ones pass; then 429 | BVA, SEC |
| TC-SRV-04 | Start the new server on a 2.0 database | Accounts, results and quizzes kept; same tables as a new database | ERR |

## Accessibility (`accessibility.spec.js`)

Each page is scanned in light and dark mode against the WCAG 2.2 AA rules that axe can test.
The expected result is that no problems are found.

| ID | Page |
|---|---|
| TC-A11Y-01 | Login, with an error message |
| TC-A11Y-02 | Registration |
| TC-A11Y-03 | Dashboard with every quiz status and the attempt history |
| TC-A11Y-04 | Exam start screen, every question type and the submit dialog |
| TC-A11Y-05 | Result |
| TC-A11Y-06 | Teacher panel, its menu on one line at 768, 900 and 1024 px, and its table with wide letters as on Linux |
| TC-A11Y-07 | Quiz editor and question bank |
| TC-A11Y-08 | Quiz results |
| TC-A11Y-09 | Students, with the reset dialog |
| TC-A11Y-10 | Account, with an error message |
| TC-A11Y-11 | Test report ("How this portal is tested") |
| TC-A11Y-12 | Page not found |
| TC-A11Y-13 | Run tests, with every kind of testing |
| TC-A11Y-14 | Practice, before and after an answer |

## Unit tests (`tests/unit/marking.spec.js`, `tests/unit/pasting.spec.js`)

These call the quiz rules in `app/quiz.js` directly: no browser, no server, no database. TC-UNIT-20 to 23 do the
same with the code that turns pasted text into questions. They are also the
structural (white-box) tests. They were written from the code's branches, and V8 code coverage counts which
lines and functions they run (`tests/support/coverage.js`). The Run tests page shows the result.

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-UNIT-01 | Grade an exam with every answer right, and one with none | 100% and Pass, 0% and Fail | EP |
| TC-UNIT-02 | 3 of 4 correct at a 75% pass mark, 2 of 3 at 67% | Pass at 75%; Fail at 66.7% | BVA |
| TC-UNIT-03 | 17 of 21 correct at an 81% pass mark | 80.9% and Fail, never "81%, Fail" | BVA |
| TC-UNIT-04 | Typed answers with other capitals, extra spaces, a curly apostrophe or another form of "é" | Counted as correct | EP |
| TC-UNIT-05 | A "choose many" answer in another order, with an option missing, or with one too many | Only all the right options, in any order, are correct | EP |
| TC-UNIT-06 | Review an exam with and without permission to show the answers | Correct answers and explanations only with permission | SEC |
| TC-UNIT-07 | Answers that cannot exist: a missing option, a fraction, an option twice, 201 characters | Refused; an empty answer counts as no answer | EP, BVA, ERR |
| TC-UNIT-08 | Check a quiz 1 ms before it opens, as it opens, 1 ms before it closes and as it closes | Upcoming, open, open, closed | BVA, ST |
| TC-UNIT-09 | Save a quiz that lasts 0 minutes | Refused | BVA |
| TC-UNIT-10 | Save a quiz that lasts 1 minute | Accepted | BVA |
| TC-UNIT-11 | Save a quiz that lasts 180 minutes | Accepted | BVA |
| TC-UNIT-12 | Save a quiz that lasts 181 minutes | Refused | BVA |
| TC-UNIT-13 | Publish a quiz with no questions, or with an unfinished question 2 | Refused, naming question 2; a draft may stay unfinished | ST |
| TC-UNIT-14 | Shuffle the questions and options of a quiz 20 times | The right answer always stays with its option | EP |
| TC-UNIT-15 | Copy a quiz with a 100-character title | An unpublished draft with new IDs, no times, and a title of 100 characters ending in "(copy)" | BVA |
| TC-UNIT-16 | A 10-minute quiz that closes in 11, 10, 9.99 and 0.5 minutes | 10, 10, 9 and 0 full minutes | BVA |
| TC-UNIT-17 | An exam with one right, one half right and one open question | Practice asks the last two and marks each answer | EP |
| TC-UNIT-18 | Accept one more short answer, then mark again | The old answer becomes correct | EP |
| TC-UNIT-19 | Pass with 60% at a 60% pass mark, then get 80% at a 90% pass mark | Best score 80%, and still passed | EP |
| TC-UNIT-20 | Paste the answer as a letter, several letters, a letter with words, or words alone | The right options are marked | EP |
| TC-UNIT-21 | Paste an unclear answer, such as "a dog", "B C" or "A) Zinc" | Nothing is marked, so the teacher is asked | EP, ERR |
| TC-UNIT-22 | Paste questions with empty lines inside, and one that starts with "E. coli" | Three complete questions | EP |
| TC-UNIT-23 | Paste "Correct answer:", an explanation of two lines, and a question that starts with "3.14" | Nothing after the answer lands in the question; "3.14" stays whole | EP |

## Run tests page (`runner.spec.js`)

| ID | Scenario | Expected result | Technique |
|---|---|---|---|
| TC-RUN-01 | A student and a signed-out visitor try the page, its API and the Playwright report | Sent to the dashboard; 403 and 401 | SEC |
| TC-RUN-02 | A teacher opens Run tests | Every group, and each kind of testing with its Playwright command and number of tests; nothing to run for exploratory testing | UC |
| TC-RUN-03 | Run the unit tests from the page | Each result appears as it finishes, all pass, and the code coverage and a link to the Playwright report are shown | UC |
| TC-RUN-04 | Start an unknown kind, start a second run during the first, then press Stop | 400, then 409, then the run stops | ST, ERR |
| TC-RUN-05 | Run the unit tests while another program holds their port | "Some failed", with the reason: a failed run is never shown as passed | ERR |
| TC-RUN-06 | Compare the IDs in this document with the IDs in the test files | They are the same | EP |

## Defect log

| ID | Defect | How it was found | Fix | Covered by |
|---|---|---|---|---|
| DEF-01 | Clicking **Submit exam** before the exam had loaded caused a script error | TC-DASH-02 failed in the first full run | Buttons stay off until the exam has loaded | TC-EXAM-10 |
| DEF-02 | If the page script failed to load, login and registration put the password in the URL | Code review | Both forms use POST | TC-LOGIN-10, TC-REG-11 |
| DEF-03 | Review marks were lost on refresh | Code review | Marks are saved on the server | TC-EXAM-11 |
| DEF-04 | An answer that failed to save still looked saved | Code review | The page shows only what the server confirmed | TC-EXAM-13, TC-EXAM-19 |
| DEF-05 | Options and buttons worked while the exam was being submitted | Code review | Everything is off during the request | TC-EXAM-15 |
| DEF-06 | A selected answer could not be removed | Code review | **Clear answer** button | TC-EXAM-12 |
| DEF-07 | A student could claim that time ran out | Code review | Only the server decides this | TC-API-17 |
| DEF-08 | An error page that was not JSON caused a script error | Code review | Such replies show a clear message | TC-LOGIN-17 |
| DEF-09 | The result page showed an empty "Answer review" after an error | Code review | The section stays hidden | TC-RES-06 |
| DEF-10 | A double click could send login or registration twice | Code review | The button is off during the request | TC-LOGIN-15, TC-REG-13 |
| DEF-11 | 66.67% passed a 67% pass mark because of rounding | Code review | The score is compared before rounding | TC-API-23 |
| DEF-12 | All data was lost when the portal restarted | Code review | Data is stored in SQLite | TC-SRV-01 |
| DEF-13 | Moving the computer clock one hour forward submitted the exam | Exploratory test (gaps list, bug 1) | The timer counts with `performance.now()` and asks the server again when the page comes back | TC-EXAM-23 |
| DEF-14 | The Back button showed an old dashboard, "Not started" for a running exam | Exploratory test (bug 2) | API replies are never cached | TC-API-43 |
| DEF-15 | When the session ended, the editor and the exam jumped to the login page and lost the work | Exploratory test (bug 3) | The page stays and says "Your session ended..."; sessions are extended while used | TC-EXAM-26, TC-TEACH-17, TC-API-44 |
| DEF-16 | A choice made offline was undone, and the warning then disappeared | Exploratory test (bug 4) | Failed choices are kept, named and sent again when the connection is back | TC-EXAM-13 |
| DEF-17 | Typing in the last seconds was lost, because saving waited for a pause | Exploratory test (bug 5) | Typing is saved at least once a second | TC-EXAM-25 |
| DEF-18 | Deleting a quiz hid a running exam and the teacher's results | Exploratory test (bug 6) | A quiz with attempts cannot be deleted, only unpublished | TC-TEACH-05, TC-API-65 |
| DEF-19 | Unpublishing showed the correct answers to students who could still retake | Exploratory test (bug 7) | Attempts left no longer depend on "published" | TC-API-53 |
| DEF-20 | A corrected answer key changed no result | Exploratory test (bug 8) | **Mark again** | TC-TEACH-16, TC-TEACH-23, TC-API-61 |
| DEF-21 | Two windows overwrote each other's changes without a word | Exploratory test (bug 9) | A version number; an old one gets 409 and a clear message | TC-TEACH-15, TC-API-60 |
| DEF-22 | A shared exam link was lost at sign-in | Exploratory test (bug 11) | The login returns to `?next=`, only for addresses of this site | TC-LOGIN-08, TC-API-70 |
| DEF-23 | "67% (pass mark 67%), Fail" | Exploratory test (bug 12) | One decimal: 66.7% | TC-API-23, TC-RES-10 |
| DEF-24 | A phone's curly apostrophe made a right answer wrong | Exploratory test (bug 13) | Text is compared after Unicode NFKC, with straight quotes | TC-API-49 |
| DEF-25 | Statistics counted attempts, not students | Exploratory test (bug 14) | Each student's best result counts | TC-API-66 |
| DEF-26 | A teacher could not see whose answers were open | Exploratory test (bug 15) | The result shows the student's name and links back to the quiz results | TC-RES-10 |
| DEF-27 | A school sharing one address locked itself out | Exploratory test (bug 16) | Only failed sign-ins count | TC-SRV-03 |
| DEF-28 | Line breaks in questions were lost, and long words made pages wider than a phone | Exploratory test (bugs 17, 18) | `white-space: pre-wrap` and `overflow-wrap: anywhere` | TC-EXAM-28 |
| DEF-29 | A refresh went back to question 1, and a second tab counted 0 saved answers | Exploratory test (bug 19) | The page remembers the question, and the dialog asks the server | TC-EXAM-24, TC-EXAM-27 |
| DEF-30 | "Attempts used: 5 of 1", an invisible name, and a bare "Cannot GET" page | Exploratory test (bug 19) | Limits count extra tries, names need a visible character, a 404 page | TC-API-55, TC-API-45, TC-API-71 |
| DEF-31 | On a phone, the teacher could not tap Edit, Results, Preview, Duplicate or Delete: the buttons stuck out of the card, under other parts of the table | The "mobile" project of the full run: six teacher tests could not click | The buttons wrap onto a new line on narrow screens | TC-TEACH-02, 03, 05, 12, 13, TC-FLOW-01 (mobile) |
| DEF-32 | The start screen promised 10 minutes, but the exam ended earlier because the quiz closed | Questions from the review agents | The card and the start screen show the time that is really left | TC-DASH-09, TC-UNIT-16 |
| DEF-33 | **Allow another try** on a closed quiz said the student could take it, but the start was refused | Questions from the review agents | The teacher is told to change the closing time first | TC-API-75 |
| DEF-34 | Answers typed offline were dropped without a word when the time ran out before the connection was back | Questions from the review agents | The result says how many answers did not arrive | TC-EXAM-30 |
| DEF-35 | The exam page said "you can leave and come back", with a link, and nothing stopped copying, pasting or printing | Checking the exam the way a cheating student would | Full screen, and copy, paste, right-click and print are off | TC-EXAM-31, TC-EXAM-32 |
| DEF-36 | A search window beside the exam was not counted, because the exam page stayed visible | Checking the exam the way a cheating student would | Losing the focus counts as leaving | TC-EXAM-33 |
| DEF-37 | A friend could sign in to the same account on another computer and answer along | Checking the exam the way a cheating student would | During an exam only the newest sign-in works | TC-API-76 |
| DEF-38 | A change made in the quiz editor before the quiz had loaded was silently lost | TC-TEACH-04 failed once in a full run | The form appears only after loading | TC-TEACH-26 |
| DEF-39 | Safari's engine on Linux saved "All marks.csv" as "All_marks.csv" | TC-STU-03 failed on GitHub, which tests on Linux | File names have no spaces | TC-STU-03 |
| DEF-40 | A refresh dropped an answer that was not saved yet, without a word | Questions from the review agents | The page keeps such answers and sends them after the refresh, unless a newer one exists | TC-EXAM-35, TC-EXAM-36 |
| DEF-41 | An answer typed in the last second never counted: the page reached 00:00 after the server had closed the exam | Questions from the review agents | The page's time ends about a second before the deadline | TC-TIME-05 |
| DEF-42 | Without a connection at 00:00, the page said "Your exam was not submitted" every second, although the server had submitted it | Questions from the review agents | A calm message, and the result opens when the server can be reached | TC-TIME-06, TC-TIME-07 |
| DEF-43 | A shared exam link was lost when a new student registered first | Questions from the review agents | Registration passes `?next=` on | TC-LOGIN-19 |
| DEF-44 | A student waiting for an exam to open never got the Start button without a refresh, and the dashboard said "You are all caught up" | Questions from the review agents | The start screen counts down and asks the server; the dashboard shows the next exam | TC-EXAM-22, TC-EXAM-37, TC-DASH-11 |
| DEF-45 | A failed quiz showed "Passed" after the teacher removed a question, and "0 of 1 student passed (100%)" during a second try | Questions from the review agents | Only the server decides who passed | TC-DASH-10, TC-TEACH-27, TC-UNIT-19 |
| DEF-46 | Pasting "Answer: B) Vitamin D" marked B and D as correct, and "Answer: a cat" marked option A | Questions from the review agents | An answer is marked only when it is clear | TC-UNIT-20, 21, 22, TC-TEACH-28 |
| DEF-47 | After a key was fixed during an exam, only the results page said that some results used the old key | Questions from the review agents | The teacher panel says so, with a link | TC-TEACH-23 |
| DEF-48 | The editor said "Everything is ready" when the quiz closed before it opened | Questions from the review agents | The editor names the problem | TC-TEACH-30 |
| DEF-49 | The reset dialog showed the name of the student before | Questions from the review agents | The title is set each time | TC-STU-04 |
| DEF-50 | **Allow another try** on an unpublished quiz said the student could take it | Questions from the review agents | The teacher is told to publish it first | TC-API-75 |
| DEF-51 | On a slow connection a refresh kept the older of two quick answers (left over from the fix of DEF-40) | Questions from the review agents | The page remembers every value it has sent | TC-EXAM-40 |
| DEF-52 | The start screen stayed on "Opens in 00:00" when the quiz was unpublished, and offered attempt 2 without a word when attempt 1 ran out (left over from the fix of DEF-44) | Questions from the review agents | The page says what happened, or opens the result | TC-EXAM-41, TC-EXAM-42 |
| DEF-53 | After pressing Enter on **Start now** the answer keys did nothing, and on a phone the last question had no way on | Questions from the review agents | The focus moves to the question; **Submit exam** takes the place of Next | TC-EXAM-02, TC-EXAM-39 |
| DEF-54 | Moving the closing time forward showed the correct answers while others were still writing | Questions from the review agents | They stay hidden until the last running exam has ended | TC-API-79 |
| DEF-55 | Leaving the exam in the same tab was not counted if the student refreshed after coming back | Questions from the review agents | The page remembers that the start screen was open | TC-EXAM-43 |
| DEF-56 | Editing a quiz ended an open preview with an error | Questions from the review agents | The preview goes on | TC-TEACH-33 |
| DEF-57 | Pasting "Correct answer: B" or a second line of the explanation put it into the question, where students could read it | Questions from the review agents | Everything after the answer belongs to the explanation | TC-UNIT-23 |
| DEF-58 | With wider letters, as on Linux, the quiz table was wider than the page at 1024 and 1200 px | TC-A11Y-06 failed on GitHub, which tests on Linux | The columns shrink, and the buttons take another line | TC-A11Y-06 |
