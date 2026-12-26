# Mail from Goa: a map for your postcards

An animated world map of your postcards, with one page for the cards you sent (Outgoing) and one for the cards you received (Incoming). Made by [@mail_from_goa](https://www.instagram.com/mail_from_goa/),
and free to copy for your own cards.
See it working at [agauns16.github.io/mail-from-goa](https://agauns16.github.io/mail-from-goa/).

**It starts empty.** No postcards, names or addresses from @mail_from_goa are in this repository.

## Make your own, step by step

You need a free GitHub account. You don't need to write any code.

1. **Copy it.** At the top of this page press **Use this template**, then **Create a new repository**. If you don't see it, press **Fork**. Call it `my-postcards` and make it public.
2. **Turn on the website.** In your copy, open **Settings**, then **Pages**. Under *Branch* choose `main` and `/ (root)`, and press **Save**. After a minute or two your map is at `https://YOUR-NAME.github.io/my-postcards/`.
3. **Make it yours.** Open `config.js`, press the pencil, change the title, your Instagram name and your home place, then press **Commit changes**.
4. **Add your cards.** Open `https://YOUR-NAME.github.io/my-postcards/add.html`. Choose **Outgoing** for a card you sent or **Incoming** for one you received. Then fill in the country, city and date, and press **Add this card**. When you have finished, press **Download feed.json**.
5. **Upload the file.** In your repository open the folder `my-cards`, press **Add file**, then **Upload files**, drop in `feed.json` and press **Commit changes**. Your cards appear on the map after a minute or two.

To add more cards later, repeat steps 4 and 5. The page remembers the cards that are already on your site.

### Add pictures to the gallery

On the same `add.html` page choose the pictures, give each one a title and pick Outgoing or Incoming. Upload the picture files to `my-cards/pictures`
without renaming them, and upload the new `feed.json` to `my-cards`.

### Change the look

| To change | Open |
|---|---|
| Title, Instagram name, home place | `config.js` |
| The little facts under each pop-up | `facts.js` |
| The logo | `art/logo.svg` (please use your own) |
| Colours and fonts | the top of `style.css` |

## Keep other people's details private

A public website can be read and copied by anyone, and GitHub keeps old versions of every file.

- Only put the country, city, dates and postcard ID in `feed.json`.
- Never add names, street addresses, phone numbers or emails.
- Never upload a photo of the address side of a card.
- Keep your address list somewhere private, such as a notebook or a locked spreadsheet.

If you upload an address by mistake, deleting the file is not enough, because the old version stays in the history.
Delete the whole repository and make a new copy.

## If something doesn't work

| What you see | What to do |
|---|---|
| "404" at your website address | Wait a few minutes, then check step 2 |
| The map is empty | Check that `feed.json` is inside `my-cards`, not beside it |
| New cards don't show | Wait two minutes, then reload the page |
| "The postcards didn't load" | Download `feed.json` again from `add.html` and upload it again |

Map borders follow Natural Earth's India point of view. See [LICENSE.md](LICENSE.md) for how you may use this.
