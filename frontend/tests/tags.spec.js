import {
  API, expect, fillNewCampaign, moderate, openCreator, openNewcomer, test,
} from './helpers.js';

// These leave campaigns that await review. journeys.spec.js counts them, so
// the name of this file has to come after it.

const suggestButton = (page) =>
  page.getByRole('button', { name: 'Suggest category and tags' });
const suggestedCategory = (page) => page.getByRole('group', { name: 'Suggested category' });
const suggestedTags = (page) => page.getByRole('group', { name: 'Suggested tags' });
const categoryField = (page) => page.getByRole('combobox', { name: 'Category' });
const addedTags = (page) =>
  page.getByRole('list', { name: 'Added tags' }).getByRole('listitem');
const tagField = (page) => page.getByLabel('Tags (optional)');

test('the AI suggests a category and tags, and the creator chooses', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'River friend');
  await page.goto('/create-campaign');

  await suggestButton(page).click();
  const tooEarly = page.getByText(/Write a title of at least 10 characters/);
  await expect(tooEarly).toBeVisible();
  await fillNewCampaign(page, 'Clean the river on Sunday');
  await expect(tooEarly).toHaveCount(0);

  let sent;
  page.on('request', (request) => {
    if (request.url().endsWith('/ai/suggest-tags')) sent = request.postDataJSON();
  });
  await suggestButton(page).click();
  await expect(page.getByText('Choose what fits.')).toBeVisible();
  expect(Object.keys(sent).sort()).toEqual(['description', 'title']);

  // What was chosen before is still there
  const category = categoryField(page);
  await expect(category).toContainText('Education');
  await expect(addedTags(page)).toHaveCount(0);

  // It is clear which one is the category, and which ones are tags
  await expect(suggestedCategory(page)).toContainText('Category');
  await expect(suggestedCategory(page).getByRole('button')).toHaveText(['Environment']);
  await expect(suggestedTags(page)).toContainText('Tags');
  await expect(suggestedTags(page).getByRole('button')).toHaveText(['#river-clean-up', '#volunteers']);

  await suggestedCategory(page).getByRole('button', { name: 'Environment' }).click();
  await expect(category).toContainText('Environment');
  await suggestedTags(page).getByRole('button', { name: '#river-clean-up' }).click();
  await suggestedTags(page).getByRole('button', { name: '#volunteers' }).click();
  await expect(addedTags(page)).toHaveText(['#river-clean-up', '#volunteers']);
  await suggestedTags(page).getByRole('button', { name: '#volunteers' }).click();
  await expect(addedTags(page)).toHaveText(['#river-clean-up']);

  // Still in the field when the form is sent, and saved all the same
  await tagField(page).fill('Nag River');
  await page.getByRole('button', { name: 'Create Campaign' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Clean the river on Sunday');
  await expect(page.getByRole('list', { name: 'Tags' }).getByRole('listitem'))
    .toHaveText(['#river-clean-up', '#nag-river']);
  await expect(page.getByText(/^[^,]+, Environment$/)).toBeVisible(); // after its type

  // A new category would send a live campaign back for review
  await page.goto(`${new URL(page.url()).pathname}/edit`);
  await expect(addedTags(page)).toHaveText(['#river-clean-up', '#nag-river']);
  await page.route(`${API}/ai/suggest-tags`, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.suggestions.category = 'medical';
    await route.fulfill({ response, json });
  });
  await suggestButton(page).click();
  await expect(suggestedCategory(page).getByRole('button', { name: 'Medical', pressed: false }))
    .toBeVisible();
  await expect(category).toContainText('Environment');
});

test('an empty category is filled in by the AI, a chosen one is not', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Undecided');
  await page.goto('/create-campaign');
  await page.getByLabel('Campaign Title').fill('Clean the river on Sunday');
  await page.getByLabel('Description').fill('We meet every Sunday to pick up plastic. '.repeat(2));
  const category = categoryField(page);
  const filledIn = page.getByText('We set the category to Environment.');
  const chip = suggestedCategory(page).getByRole('button', { name: 'Environment' });

  await suggestButton(page).click();
  await expect(category).toContainText('Environment');
  await expect(filledIn).toBeVisible();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(suggestedTags(page).getByRole('button', { pressed: false })).toHaveCount(2);
  await expect(addedTags(page)).toHaveCount(0);

  // It can be taken back
  await chip.click();
  await expect(category).toContainText('Select a category');
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(filledIn).toHaveCount(0);

  // Google takes a moment. What somebody does in the meantime counts
  let answer;
  await page.route(`${API}/ai/suggest-tags`, async (route) => {
    await new Promise((resolve) => { answer = resolve; });
    await route.fallback();
  });
  const isAsked = () => expect.poll(() => typeof answer).toBe('function');
  await suggestButton(page).click();
  await isAsked();
  await category.click();
  await page.getByRole('option', { name: 'Medical' }).click();
  answer();
  await expect(suggestButton(page)).toBeEnabled();
  await expect(category).toContainText('Medical');
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(filledIn).toHaveCount(0);

  // Also a form that was sent too early
  await chip.click();
  await chip.click();
  await expect(category).toContainText('Select a category');
  answer = undefined;
  await suggestButton(page).click();
  await isAsked();
  await page.getByRole('button', { name: 'Create Campaign' }).click();
  // At the field, and in the list next to the button
  const missing = page.getByText('Please select a category');
  await expect(missing).toHaveCount(2);
  answer();
  await expect(category).toContainText('Environment');
  await expect(missing).toHaveCount(0);
});

test('the form works without the AI', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Without help');
  const headers = {
    'Access-Control-Allow-Origin': new URL(page.url()).origin,
    'Access-Control-Allow-Credentials': 'true',
  };
  const answer = (path, status, json) =>
    page.route(`${API}/ai/${path}`, (route) =>
      (route.request().method() === 'OPTIONS'
        ? route.fallback()
        : route.fulfill({ status, headers, json })));

  // No key on the server, or no answer at all
  for (const prepare of [
    () => answer('status', 200, { status: 'success', data: { suggestTags: false } }),
    () => answer('status', 500, { status: 'error', message: 'Broken' }),
    () => page.route(`${API}/ai/status`, (route) => route.abort()),
  ]) {
    await prepare();
    const asked = page.waitForRequest(`${API}/ai/status`);
    await page.goto('/create-campaign');
    await asked;
    await expect(tagField(page)).toBeVisible();
    await expect(suggestButton(page)).toHaveCount(0);
    await page.unrouteAll();
  }

  await fillNewCampaign(page, 'Benches for the park');
  const message = 'Suggestions are not available right now.';
  await answer('suggest-tags', 503, { status: 'error', message });
  await suggestButton(page).click();
  await expect(page.getByText(message)).toBeVisible();

  // Only one of the two, or neither
  for (const [category, tags] of [['environment', []], [null, ['benches']], [null, []]]) {
    await page.unrouteAll();
    await answer('suggest-tags', 200, {
      status: 'success', data: { suggestions: { category, tags } },
    });
    await suggestButton(page).click();
    await expect(suggestedCategory(page)).toHaveCount(category ? 1 : 0);
    await expect(suggestedTags(page)).toHaveCount(tags.length);
  }
  await expect(page.getByText('There are no suggestions for this text')).toBeVisible();

  await page.unrouteAll();
  await page.route(`${API}/ai/suggest-tags`, (route) => route.abort());
  await suggestButton(page).click();
  await expect(page.getByText('Unable to connect')).toBeVisible();

  await page.getByRole('button', { name: 'Create Campaign' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Benches for the park');
  await expect(page.getByRole('list', { name: 'Tags' })).toHaveCount(0);
});

test('a slow suggestion is asked for only once', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'In a hurry');
  await fillNewCampaign(page, 'Lights for the playground');
  let asked = 0;
  let answer;
  const waiting = new Promise((resolve) => { answer = resolve; });
  await page.route(`${API}/ai/suggest-tags`, async (route) => {
    asked += 1;
    await waiting;
    await route.fallback();
  });
  await suggestButton(page).dblclick();
  await expect(suggestButton(page)).toBeDisabled();
  answer();
  await expect(suggestedCategory(page)).toBeVisible();
  expect(asked).toBe(1);
});

test('typing, pasting and removing tags', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Tag writer');
  await fillNewCampaign(page, 'Shoes for the running club');
  const field = tagField(page);
  const problem = page.getByText(/Each tag needs 2 to 30 letters/);

  await field.fill('School Books');
  await field.press('Enter');
  await expect(addedTags(page)).toHaveText(['#school-books']);
  await expect(field).toHaveValue('');
  await expect(page).toHaveURL('/create-campaign');
  await field.pressSequentially('#school_books,किताबें,');
  await expect(addedTags(page)).toHaveText(['#school-books', '#किताबें']);

  await field.fill('x');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(problem).toBeVisible();
  await expect(field).toHaveValue('x');
  await field.press('End');
  await field.pressSequentially('y');
  await expect(problem).toHaveCount(0);

  // Pasted: all but the last one are complete
  await field.fill('pens, paper , ink');
  await expect(addedTags(page)).toHaveCount(4);
  await expect(field).toHaveValue('ink');
  await field.press('Enter');
  await expect(addedTags(page)).toHaveCount(5);
  await field.fill('one more');
  await field.press('Enter');
  await expect(page.getByText('You can add at most 5 tags.')).toBeVisible();

  // Text that is no tag stops the form, instead of getting lost
  await page.getByRole('button', { name: 'Remove tag ink' }).click();
  await field.fill('2026');
  await page.getByRole('button', { name: 'Create Campaign' }).click();
  await expect(problem.first()).toBeVisible();
  await expect(page).toHaveURL('/create-campaign');
  await field.fill('');
  await expect(problem).toHaveCount(0);

  // With the keyboard, the focus goes back to the field
  await page.getByRole('button', { name: 'Remove tag paper' }).press('Enter');
  await expect(field).toBeFocused();
  await expect(addedTags(page)).toHaveText(['#school-books', '#किताबें', '#pens']);
  await page.getByRole('button', { name: 'Create Campaign' }).click();
  await expect(page.getByRole('list', { name: 'Tags' }).getByRole('listitem'))
    .toHaveText(['#school-books', '#किताबें', '#pens']);
});

test('finding campaigns by a tag', async ({ openAs }) => {
  const moderator = await openAs('moderator');
  const { page: creator, campaign } = await openCreator(
    openAs, 'Kite maker', 'Kites with a tag', 'participation',
    { tags: ['kite flying', 'किताबें और पेन'] },
  );
  const visitor = await openAs();
  const filter = visitor.getByRole('combobox', { name: 'Filter by tag' });
  const card = visitor.getByRole('link', { name: 'Kites with a tag' });

  // Not before it is public
  await visitor.goto('/campaigns?tag=kite-flying');
  await expect(visitor.getByText('No campaigns match your current filters')).toBeVisible();

  await moderator.goto('/admin/campaigns');
  await moderator.getByRole('button', { name: 'Review Kites with a tag' }).click();
  await expect(moderator.getByRole('dialog').getByText('#kite-flying')).toBeVisible();
  await moderate(moderator, campaign, 'approve');

  await visitor.goto(`/campaigns/${campaign.slug}`);
  await visitor.getByRole('link', { name: '#किताबें-और-पेन' }).click();
  await expect(visitor).toHaveURL(/\/campaigns\?tag=/);
  await expect(filter).toContainText('#किताबें-और-पेन');
  await expect(card).toBeVisible();
  await expect(visitor.getByRole('article')).toHaveCount(1);

  await filter.click();
  await visitor.getByRole('option', { name: '#kite-flying' }).click();
  await expect(visitor).toHaveURL('/campaigns?tag=kite-flying');
  await expect(visitor.getByRole('article')).toHaveCount(1);
  await visitor.getByRole('button', { name: 'Clear filters' }).click();
  await expect(visitor).toHaveURL('/campaigns');
  await expect(filter).toContainText('All tags');
  await expect(visitor.getByRole('article').nth(1)).toBeVisible();

  // Typed by hand, or not a tag at all
  await visitor.goto('/campaigns?tag=Kite%20Flying');
  await expect(card).toBeVisible();
  await expect(visitor.getByRole('article')).toHaveCount(1);
  await visitor.goto('/campaigns?tag=%3Cb%3E');
  await expect(filter).toContainText('All tags');
  await expect(visitor.getByRole('article').nth(1)).toBeVisible();

  // Together with the search around a place
  await visitor.goto('/campaigns?near=1&tag=kite-flying');
  await visitor.getByLabel('Search for a place').fill('Delhi');
  await visitor.getByLabel('Search for a place').press('Enter');
  const asked = visitor.waitForRequest(/nearby/);
  await visitor.getByRole('button', { name: 'Nagpur, India' }).click();
  expect(new URL((await asked).url()).searchParams.get('tags')).toBe('kite-flying');

  // Changing the tags of a live campaign needs a new review
  await creator.goto(`/campaigns/${campaign.slug}/edit`);
  await creator.getByRole('button', { name: 'Remove tag kite-flying' }).click();
  await creator.getByRole('button', { name: /save/i }).click();
  await creator.getByRole('button', { name: 'Save and send for review' }).click();
  await expect(creator.getByText('Pending review')).toBeVisible();
  await expect(creator.getByRole('link', { name: '#kite-flying' })).toHaveCount(0);
});

test('the filter still works when the list of tags cannot be loaded', async ({ openAs }) => {
  const page = await openAs();
  await page.route(`${API}/campaign/tags`, (route) => route.abort());
  await page.goto('/campaigns');
  const filter = page.getByRole('combobox', { name: 'Filter by tag' });
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(filter).toBeDisabled();
  await page.goto('/campaigns?tag=no-such-tag');
  await expect(filter).toContainText('#no-such-tag');
  await expect(page.getByText('No campaigns match your current filters')).toBeVisible();
  await page.getByRole('button', { name: 'Clear all filters' }).click();
  await expect(page.getByRole('article').first()).toBeVisible();
});
