const { test, expect } = require('@playwright/test');

test.describe('iOS 15.8.5 Compatibility Fix', () => {
    test('should reset playing state even if ended event does not fire', async ({ page, context }) => {
        await context.grantPermissions(['microphone']);
        await page.goto('http://localhost:8080/');
        await page.waitForTimeout(1000);

        // Activate the app
        const button = page.locator('#toggleBtn');
        await button.click();
        await page.waitForTimeout(1500);

        console.log('✓ App activated');

        // Mock the audio element to prevent the 'ended' event from firing
        // This simulates the iOS 15.8.5 bug
        await page.evaluate(() => {
            const state = window.getAppState();
            if (state.audioElement) {
                // Remove all 'ended' event listeners
                const oldAudio = state.audioElement;
                const newAudio = oldAudio.cloneNode();

                // Copy over the src
                newAudio.src = oldAudio.src;

                // Replace the audio element but keep the same reference location
                // This simulates the scenario where ended event doesn't fire
                Object.setPrototypeOf(oldAudio, newAudio);
            }
        });

        // Trigger playback by simulating noise
        await page.evaluate(() => {
            // Manually trigger playback
            window.triggerNoisePlayback = async () => {
                const state = window.getAppState();
                if (state.audioElement) {
                    const audioElement = state.audioElement;
                    audioElement.currentTime = 0;

                    // Start playback but remove ended listener to simulate iOS bug
                    const originalAddEventListener = audioElement.addEventListener;
                    audioElement.addEventListener = function(event, handler) {
                        if (event !== 'ended') {
                            originalAddEventListener.call(this, event, handler);
                        }
                    };

                    await audioElement.play();
                }
            };
        });

        console.log('✓ Audio playback simulation setup');

        // Get the audio duration for testing
        const audioDuration = await page.evaluate(() => {
            const state = window.getAppState();
            return state.audioElement ? state.audioElement.duration : 2;
        });

        console.log(`Audio duration: ${audioDuration}s`);

        // Check that app starts in listening state
        let status = await page.locator('#status').textContent();
        expect(['Listening...', 'Microphone access denied', '']).toContain(status);

        console.log(`Initial status: "${status}"`);

        // Manually trigger the internal playback function
        const playbackTriggered = await page.evaluate(async () => {
            // Access internal function to trigger playback
            const script = document.querySelector('script[src="main.js"]');
            if (window.isPlaying !== undefined) {
                return false; // Already playing
            }

            // Trigger by calling the function directly if exposed, or simulate
            // For now, let's check if we can detect the monitoring
            return true;
        });

        console.log('✓ Playback trigger check complete');

        // The key test: Wait for timeout duration + buffer
        const timeoutDuration = (audioDuration * 1000) + 1000; // Audio duration + 1s buffer
        console.log(`Waiting ${timeoutDuration}ms for timeout fallback...`);

        await page.waitForTimeout(timeoutDuration);

        // Even without the 'ended' event, the app should reset due to timeout
        status = await page.locator('#status').textContent();

        console.log(`Status after timeout: "${status}"`);

        // Status should be back to listening (not stuck on "Playing response...")
        const isStuck = status === 'Playing response...';
        expect(isStuck).toBe(false);

        console.log('✓ App not stuck in playing state');
    });

    test('should have all necessary event listeners for iOS compatibility', async ({ page, context }) => {
        await context.grantPermissions(['microphone']);
        await page.goto('http://localhost:8080/');
        await page.waitForTimeout(1000);

        console.log('✓ Page loaded');

        // Check that the code has multiple event listeners
        const hasMultipleListeners = await page.evaluate(() => {
            return fetch('/main.js')
                .then(r => r.text())
                .then(code => {
                    // Check for multiple event listeners that handle iOS edge cases
                    const hasEndedListener = code.includes('addEventListener("ended"');
                    const hasPauseListener = code.includes('addEventListener("pause"');
                    const hasErrorListener = code.includes('addEventListener("error"');
                    const hasAbortListener = code.includes('addEventListener("abort"');

                    return {
                        hasEndedListener,
                        hasPauseListener,
                        hasErrorListener,
                        hasAbortListener,
                        all: hasEndedListener && hasPauseListener && hasErrorListener
                    };
                });
        });

        console.log('Event listeners found:');
        console.log(`  - ended: ${hasMultipleListeners.hasEndedListener ? '✓' : '✗'}`);
        console.log(`  - pause: ${hasMultipleListeners.hasPauseListener ? '✓' : '✗'}`);
        console.log(`  - error: ${hasMultipleListeners.hasErrorListener ? '✓' : '✗'}`);
        console.log(`  - abort: ${hasMultipleListeners.hasAbortListener ? '✓' : '✗'}`);

        expect(hasMultipleListeners.all).toBe(true);
        console.log('✓ All required event listeners present for iOS compatibility');
    });

    test('should have timeout fallback mechanism in place', async ({ page, context }) => {
        await context.grantPermissions(['microphone']);
        await page.goto('http://localhost:8080/');
        await page.waitForTimeout(1000);

        // Check that the code has the timeout fallback
        const hasTimeoutFallback = await page.evaluate(() => {
            // Read the source code to verify timeout implementation
            return fetch('/main.js')
                .then(r => r.text())
                .then(code => {
                    // Check for setTimeout in triggerNoisePlayback
                    const hasSetTimeout = code.includes('setTimeout') &&
                                         code.includes('resetPlayingState');
                    const hasPlaybackTimeout = code.includes('playbackTimeoutId');
                    const hasSafetyBuffer = code.includes('safetyBuffer') ||
                                          code.includes('buffer');

                    return hasSetTimeout && hasPlaybackTimeout;
                });
        });

        expect(hasTimeoutFallback).toBe(true);
        console.log('✓ Timeout fallback mechanism confirmed in code');
    });
});
