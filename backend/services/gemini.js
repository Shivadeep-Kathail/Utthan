/**
 * Asks Google Gemini a question and returns its answer as an object.
 *
 * It only works with a GEMINI_API_KEY, so check isConfigured() first. The key
 * never leaves the server. Google is told not to store the question, and error
 * messages from here never contain the key, the question or the answer, so
 * they can be logged.
 *
 * https://ai.google.dev/gemini-api/docs/interactions-overview
 */
const ADDRESS = 'https://generativelanguage.googleapis.com/v1beta/interactions';
// The version of Google's request and response format this was written for
const API_REVISION = '2026-05-20';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const TIMEOUT = 15 * 1000;
// Google is often overloaded for just a moment
const OVERLOADED = 503;
const PAUSE = 1000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const readKey = () => process.env.GEMINI_API_KEY?.trim();

exports.isConfigured = () => Boolean(readKey());

const send = async (body, signal) => {
  try {
    const res = await fetch(ADDRESS, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Revision': API_REVISION,
        'x-goog-api-key': readKey(),
      },
      body: JSON.stringify(body),
      signal,
    });
    return { res, text: await res.text() };
  } catch (err) {
    const reason =
      err.name === 'TimeoutError'
        ? `no answer within ${TIMEOUT / 1000} seconds`
        : `the request failed (${err.cause?.code ?? err.name})`;
    // When a key has characters that can't be sent, the message contains it
    // eslint-disable-next-line preserve-caught-error
    throw new Error(`Gemini: ${reason}`);
  }
};

/** Send it, and once more after an overload. Both share the time limit. */
const sendPatiently = async (body) => {
  const signal = AbortSignal.timeout(TIMEOUT);
  const answer = await send(body, signal);
  if (answer.res.status !== OVERLOADED) return answer;
  await wait(PAUSE);
  return send(body, signal);
};

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/**
 * Google's word for what went wrong, such as API_KEY_INVALID. Its message is
 * mostly left out, because it can repeat a part of the question. Only when our
 * project is refused (no free plan, no credits), its first sentence says why.
 */
const readReason = (status, answer) => {
  // Depending on where it was refused, the error comes alone or in a list
  const error = [answer].flat()[0]?.error;
  const details = [error?.details ?? []].flat();
  const reason = details.find((detail) => detail?.reason)?.reason;
  const word = `(${reason ?? error?.status ?? error?.code ?? 'no reason'})`;

  const isAboutProject = status === 402 || status === 403;
  if (!isAboutProject || typeof error?.message !== 'string') return word;
  const [sentence] = error.message.split(/(?<=\.)\s/);
  return `${word}: ${sentence.replaceAll(readKey(), '[key]')}`;
};

/** Everything the model wrote, without the steps it took before that. */
const readOutput = (interaction) =>
  (Array.isArray(interaction?.steps) ? interaction.steps : [])
    .filter((step) => step?.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .filter((part) => part?.type === 'text')
    .map((part) => part.text)
    .join('');

/**
 * `instructions` say what to do and `input` is what to do it with. `schema` is
 * the JSON schema of the answer. Google follows it, but the caller still has
 * to check what the answer says.
 */
exports.ask = async ({ instructions, input, schema, maxTokens = 1000 }) => {
  const { res, text } = await sendPatiently({
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
    system_instruction: instructions,
    input,
    response_format: { type: 'text', mime_type: 'application/json', schema },
    generation_config: { max_output_tokens: maxTokens },
    store: false,
  });

  const interaction = parse(text);
  if (!res.ok) {
    throw new Error(
      `Gemini: refused with ${res.status} ${readReason(res.status, interaction)}`,
    );
  }
  if (interaction?.status !== 'completed') {
    throw new Error(`Gemini: not completed (${interaction?.status})`);
  }
  const answer = parse(readOutput(interaction));
  if (answer === null || typeof answer !== 'object') {
    throw new Error('Gemini: the answer is not a JSON object');
  }
  return answer;
};
