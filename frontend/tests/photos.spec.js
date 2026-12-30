import { expect, openApproved, test, UPLOADED, uploadPhoto } from './helpers.js';

// Photos in Cloudinary. The browser asks for one that fits the place it is in,
// and the server's own copy, which nobody needs in full size, stays there.

/** Which photo the browser took: its width, and that it is really there. */
const readPhoto = (photo) => photo.evaluate(async (one) => {
  await one.decode();
  return one.currentSrc;
});
const inWidth = (address, width) =>
  address.replace('/upload/', `/upload/c_limit,f_auto,q_auto,w_${width}/`);

test('photos are loaded in the size that fits', async ({ openAs }) => {
  test.setTimeout(60_000);
  const uploader = await openAs('user');
  const [cover, photo] = [await uploadPhoto(uploader), await uploadPhoto(uploader)];
  expect(cover).toMatch(UPLOADED);
  const { campaign } = await openApproved(openAs, 'Painter', 'A mural for the station', 'participation', {
    coverImage: cover, images: [photo],
  });

  for (const [width, deviceScaleFactor, sizes] of [
    // Wide screen: about 540px for the cover, 420px for the others
    [1280, 1, { cover: 800, photo: 800, large: 1600 }],
    [1280, 2, { cover: 1600, photo: 1600, large: 1600 }],
    // A phone: the whole width, half of it, and the whole again
    [360, 1, { cover: 400, photo: 400, large: 400 }],
    [360, 3, { cover: 1600, photo: 800, large: 1600 }],
  ]) {
    await test.step(`${width}px, ${deviceScaleFactor} points per pixel`, async () => {
      // A new window each time, because browsers like to use what they have
      const page = await openAs(undefined, { viewport: { width, height: 800 }, deviceScaleFactor });
      await page.goto(`/campaigns/${campaign.slug}`);
      const main = page.getByRole('main');
      expect(await readPhoto(main.getByRole('img', { name: campaign.title, exact: true })))
        .toBe(inWidth(cover, sizes.cover));
      const small = main.getByRole('button').getByRole('img');
      await small.scrollIntoViewIfNeeded();
      expect(await readPhoto(small)).toBe(inWidth(photo, sizes.photo));
      await small.click();
      expect(await readPhoto(page.getByRole('dialog').getByRole('img')))
        .toBe(inWidth(photo, sizes.large));
    });
  }
});
