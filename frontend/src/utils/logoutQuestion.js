/**
 * A page with answers that would be lost can ask something before the visitor
 * logs out. The router can't do it: by the time it goes to another page, they
 * are logged out already. See useLeaveQuestion.
 */

let ask = null;

/**
 * `question` resolves to whether they may be logged out. Returns a function
 * that takes it back.
 */
export function setLogoutQuestion(question) {
  ask = question;
  return () => {
    if (ask === question) ask = null;
  };
}

export const mayLogOut = async () => (ask ? ask() : true);
