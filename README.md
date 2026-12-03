# Christmas Memory Universe

A Christmas letter opens into a rotating memory tree. Explore its stars and Polaroids, customize the album in your browser, and privately send the finished gift as a single file.

## Run locally

With Node.js 22 or newer:

```sh
npm ci
npm test
npm run build
npm run dev -- --production
```

Open http://localhost:4173/. Run `npm run dev` to serve the source files during development. Run `npm run build` again after changing the code. The project uses browser ES modules, so use an HTTP server to open it.

## Make and send your gift

1. Open the seal and choose **Edit album**.
2. Choose or drop your photos. Expand a photo to edit its title, date, memory, crop, or order. **Remove sample photos** clears the eight illustrated examples.
3. In **Envelope and letters**, personalize the title, add your friend's name and greetings, and write the optional final letter. Use **Tree and atmosphere** to change the colors, speed, density, and snow. In **Music**, select your own audio file.
4. Select **Export album** to download `Christmas-Memories.memoryalbum`. Keep a copy for yourself and send the file directly to your friend alongside the website link.
5. Your friend opens the site, chooses **Import an album** on the envelope screen, and selects your file. The site then opens in Gift Mode. To preview that mode yourself, choose **Preview gift**. Use the browser Back button or remove `?gift` from the URL to resume editing.

JPEG, PNG, WebP and additional raster formats supported by the current browser can be selected. The editor stores a full photo at up to 2,200 pixels on its longest side and a separate thumbnail. It handles up to 100 photos, 30 MB of audio, and a 260 MB complete album. The crop is used on 3D cards. The focused photo preserves the full image ratio.

## Controls

| Input | Action |
| --- | --- |
| Drag or swipe | Rotate the tree or universe |
| Scroll or use a two-finger pinch | Zoom |
| Select a Polaroid or **View photos** | Open a photo |
| Space | Scatter or gather |
| Left and right arrows | Rotate, or change photos while one is open |
| Plus and minus | Zoom |
| Enter | Open a central photo |
| Escape | Close the focused photo or the letter |
| M | Mute or unmute |

To try optional hand controls, select **Hand gestures** and allow the camera. Show one hand. An open palm scatters the tree, a fist gathers it, and horizontal motion rotates the view. A thumb–index pinch opens a photo. Release the pinch before repeating it to close the photo. Select **Turn off** to release the camera. Hand tracking uses MediaPipe in the browser and requires a secure origin and access to model assets.

## Offline and privacy

**Export offline gift** creates a ZIP with the site, album, and startup steps. Extract it and serve the folder locally with Python, then open `http://localhost:8000/?offline`. You can also run `node scripts/standalone.mjs` after the build to create `dist/Christmas-Memory-Universe.html`, a double-clickable version that can import an album. The offline versions use the Canvas renderer and works with mouse, touch and keyboard without internet access. Browser hand tracking is available on the connected site.

Personal photos, custom text, and audio are written to IndexedDB and exported through browser-generated local downloads. Once imported, the current browser has its own copy. The site contains no photo upload endpoint or analytics. The camera stream stays in memory. Git and the deployment contain only the app and public example content. The Pages build bundles Three.js from its pinned public npm release. The local server can use the same release from jsDelivr. Optional MediaPipe downloads its public runtime and model when enabled. GitHub Pages hosts the app shell. Gift Mode hides editing controls, and opening the public link shows only samples until a recipient imports their file. Exported files contain readable private media, so share them directly. Browser data can be cleared under **Delete local album**.

## Hosting and maintenance

The production build copies a fixed allowlist of public source files into `dist/`. A Pages workflow builds and deploys `main` after tests pass. Set **Settings → Pages → Build and deployment → Source → GitHub Actions** in the public repository to activate it. The expected project URL under the requested account is `https://allie4ever.github.io/christmas-memory-universe/`.

The WebGL path uses Three.js r179. On machines without WebGL or without access to the Three.js module, a perspective Canvas renderer keeps opening, photography, motion, and navigation usable. MediaPipe is loaded only when hand tracking is enabled. The built-in photos are generated landscape illustrations. No default music is embedded.
