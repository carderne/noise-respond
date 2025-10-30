# Noise Respond

**NB: This whole thing was made by Claude, I have not looked at the code.**

A simple noise-activated audio response app built with vanilla HTML and JavaScript.

When the app detects noise above a certain threshold, it plays an audio file.

<img width="893" height="328" alt="screen" src="https://github.com/user-attachments/assets/51ad25e6-3e96-465f-aaf6-132f4e11a8c2" />

## Quickstart
1. Place your desired noise file at `public/noise.mp3`.
I used [online-voice-recorder.com](https://online-voice-recorder.com/) to generate one.

2. Start the server:
```bash
npm install
npm start
```

3. Open [localhost:8080](http://localhost:8080) in your browser.

4. Click the "Activate" button

5. Click "Deactivate" to stop listening

## Offline Mode (PWA)

The app can work **completely offline** (you don't need to keep the server running).

You need to somehow get it running over HTTPS.
I use [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) for this all the time.
Or deploy it to Github Pages.

1. Visit your HTTPS URL on your iOS device.
2. Chose Share -> Add to Home Screen.
3. Open the PWA
4. The whole thing including the noise file will be cached for offline use.
5. (You can kill the HTTPS website now if you want).

## Adjust the Threshold

Edit the `NOISE_THRESHOLD` value in `public/main.js` (line 21):
- Default: 0.1 (range: 0 to 1)
- Lower values = more sensitive
- Higher values = less sensitive

## Testing

Run the automated tests:
```bash
npm test                                   # Run main test suite
npx playwright test test-offline.spec.js   # Test offline functionality
```

## No Build Step Required

This app uses vanilla JavaScript with no build step, frameworks, or dependencies (except for testing). Just HTML, CSS, and JavaScript!
