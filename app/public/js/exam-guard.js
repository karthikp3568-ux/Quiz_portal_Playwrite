// Makes cheating harder while an exam is running: full screen, no copying or pasting, and a count of
// how often the student leaves. A web page cannot see a second phone, so the teacher still decides.
import { $ } from './common.js';

const BLOCKED = ['copy', 'cut', 'paste', 'dragstart', 'drop', 'contextmenu'];

let asked = false; // full screen was asked for on this page
let away = false; // the student left and is not back yet

function showExam() {
  $('outside').hidden = true;
  $('exam').hidden = false;
  $('question').focus();
}

// Hides the questions until the student is back in full screen. The time keeps running.
function hideExam() {
  $('confirm').close();
  $('exam').hidden = true;
  $('outside').hidden = false;
  $('outside-button').focus();
}

// Browsers allow this only right after a click. Some, such as Safari on an iPhone, cannot do it at all.
// The exam goes on without full screen then.
export async function enterFullScreen() {
  asked = true;
  try {
    await document.documentElement.requestFullscreen();
    return true;
  } catch {
    return false;
  }
}

export const leaveFullScreen = () => document.fullscreenElement && document.exitFullscreen();

// Starts watching. onReturn runs each time the student comes back, onBlocked after a blocked copy or paste.
export function guardExam({ onReturn, onBlocked }) {
  const leave = () => {
    away = true;
  };
  const comeBack = () => {
    if (!away || document.hidden) return;
    away = false;
    onReturn();
  };
  // "blur" also notices a window beside the exam, which leaves the exam page visible.
  addEventListener('blur', leave);
  addEventListener('focus', comeBack);
  document.addEventListener('visibilitychange', () => (document.hidden ? leave() : comeBack()));
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) return;
    leave();
    hideExam();
  });
  $('outside-button').addEventListener('click', async () => {
    await enterFullScreen();
    showExam();
    comeBack();
  });
  for (const type of BLOCKED) {
    document.addEventListener(type, (event) => {
      event.preventDefault();
      onBlocked();
    });
  }
  // A refresh always ends full screen, and only a click can bring it back.
  if (!asked && document.fullscreenEnabled) hideExam();
}
