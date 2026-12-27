/**
 * Checks a form of react-hook-form. Resolves to its answers as they are sent,
 * or to null when something is wrong. Its fields show what that is.
 */
export async function checkForm(form) {
  let answers = null;
  await form.handleSubmit((data) => { answers = data; })();
  return answers;
}
