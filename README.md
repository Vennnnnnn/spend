# spend. Personal expense tracker
Try it now --> https://vennnnnnn.github.io/spend/

No dependencies, accounts, backend, or paid services. All records stay in IndexedDB on the device/browser used. Export JSON backups regularly; CSV and Excel exports are for viewing, not restoring. Restoring JSON replaces current data. Changing hosting URL or browser creates a separate database.

## Publish free on GitHub Pages
1. Create a public repository named `spend` at github.com (free account).
2. Extract this ZIP, upload all files at the repository root, and commit.
3. Repository Settings > Pages > Build and deployment > Deploy from a branch > main > / (root) > Save.
4. Open the published URL shown in Pages, usually https://YOUR-USERNAME.github.io/spend/.
5. Android Chrome: menu > Install app or Add to Home screen. iPhone Safari: Share > Add to Home Screen. Open online first so the service worker can cache files.

## Test locally
From the extracted folder run `python3 -m http.server 8000`, then open http://localhost:8000 in Chrome. Do not double-click index.html for PWA installation. Local test data does not transfer to the hosted URL unless exported/imported.

## Notes
TNG balances are manually recorded snapshots, never expenses. Reconciliation shows balance change plus recorded TNG expenses; top-ups and refunds can explain differences. Petrol uses odometer km. Archive hides categories/payment types but retains historical records; renaming updates historical labels. No external libraries or CDN requests. Browser storage can be cleared, so keep backups. Avoid editing simultaneously in multiple browser tabs. Browser compatibility and installation should be verified on your actual phone.
