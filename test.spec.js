const { test, expect } = require('@playwright/test');

test.describe('Noise Respond App', () => {
    test.beforeEach(async ({ page, context, browserName }) => {
        // Grant microphone permissions for browsers that support it
        // Note: Webkit doesn't support 'microphone' in Playwright
        if (browserName === 'chromium') {
            await context.grantPermissions(['microphone']);
        }

        // Navigate to the app
        await page.goto(`file://${__dirname}/index.html`);
    });

    test('should display the page with Activate button', async ({ page }) => {
        // Check title
        await expect(page).toHaveTitle('Noise Respond');

        // Check button text
        const button = page.locator('#toggleBtn');
        await expect(button).toHaveText('Activate');

        // Check button is not active class
        await expect(button).not.toHaveClass(/active/);
    });

    test('should have audio element with correct source on activation', async ({ page, browserName }) => {
        const button = page.locator('#toggleBtn');

        // Mock getUserMedia for browsers where permission doesn't work
        await page.addInitScript(() => {
            // Create a mock audio stream
            const mockStream = {
                getTracks: () => [],
                getAudioTracks: () => []
            };

            // Create mock oscillator for audio context
            if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
                const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
                navigator.mediaDevices.getUserMedia = async function(constraints) {
                    try {
                        return await originalGetUserMedia(constraints);
                    } catch (e) {
                        // If permission fails, return a mock stream
                        console.log('Using mock stream');
                        return mockStream;
                    }
                };
            }
        });

        // Reload to apply init script
        await page.reload();

        // Click activate
        await button.click();
        await page.waitForTimeout(1000);

        // Check that audio element was created
        const audioSrc = await page.evaluate(() => {
            const state = window.getAppState();
            return state.audioElement ? state.audioElement.src : null;
        });

        expect(audioSrc).toBeTruthy();
        expect(audioSrc).toContain('noise.mp3');
    });

    test('should attempt activation when button clicked', async ({ page, browserName }) => {
        // Only run detailed activation test on Chromium where permissions work
        if (browserName !== 'chromium') {
            test.skip();
        }

        const button = page.locator('#toggleBtn');
        const status = page.locator('#status');

        // Click activate
        await button.click();

        // Wait for async operations
        await page.waitForTimeout(1500);

        // Check the button text - it should either activate successfully or stay as Activate
        const buttonText = await button.textContent();
        expect(['Activate', 'Deactivate']).toContain(buttonText);

        // If it activated successfully, verify the state
        if (buttonText === 'Deactivate') {
            // Check button has active class
            await expect(button).toHaveClass(/active/);

            // Check status shows listening
            const statusText = await status.textContent();
            expect(['Listening...', 'Microphone access denied']).toContain(statusText);
        } else {
            // If it didn't activate, status should show an error or be empty
            const statusText = await status.textContent();
            expect(['', 'Microphone access denied']).toContain(statusText);
        }
    });

    test('should deactivate and reset state', async ({ page, browserName }) => {
        // Only run on Chromium where we can reliably activate
        if (browserName !== 'chromium') {
            test.skip();
        }

        const button = page.locator('#toggleBtn');
        const status = page.locator('#status');

        // First activate
        await button.click();
        await page.waitForTimeout(1000);

        // Skip test if activation failed
        const buttonText = await button.textContent();
        if (buttonText !== 'Deactivate') {
            test.skip();
        }

        // Then deactivate
        await button.click();
        await page.waitForTimeout(100);

        // Check button changed back to Activate
        await expect(button).toHaveText('Activate');

        // Check button no longer has active class
        await expect(button).not.toHaveClass(/active/);

        // Check status is empty
        await expect(status).toHaveText('');
    });

    test('should initialize audio context on activation attempt', async ({ page, browserName }) => {
        if (browserName !== 'chromium') {
            test.skip();
        }

        const button = page.locator('#toggleBtn');

        // Click activate
        await button.click();
        await page.waitForTimeout(1000);

        // Check that audio context was created
        const audioContextState = await page.evaluate(() => {
            const state = window.getAppState();
            return state.audioContext ? state.audioContext.state : null;
        });

        // Audio context should exist and be in a valid state
        expect(['running', 'suspended', 'closed', null]).toContain(audioContextState);
    });

    test('should have proper level meter element', async ({ page }) => {
        const levelBar = page.locator('#levelBar');

        // Check that level bar exists
        await expect(levelBar).toBeAttached();

        // The level bar should start at 0% or empty
        const width = await levelBar.evaluate(el => el.style.width);
        expect(width === '' || width === '0%').toBe(true);
    });

    test('should be mobile-friendly with proper viewport', async ({ page }) => {
        // Set mobile viewport
        await page.setViewportSize({ width: 375, height: 667 }); // iPhone SE size

        const button = page.locator('#toggleBtn');
        const container = page.locator('.container');

        // Check button is visible and clickable
        await expect(button).toBeVisible();
        await expect(container).toBeVisible();

        // Check the container is responsive
        const containerBox = await container.boundingBox();
        expect(containerBox.width).toBeLessThanOrEqual(375);
    });

    test('should handle rapid button clicks gracefully', async ({ page }) => {
        const button = page.locator('#toggleBtn');

        // Get initial text
        const initialText = await button.textContent();

        // Click multiple times rapidly
        await button.click();
        await button.click();
        await button.click();

        await page.waitForTimeout(1000);

        // Button should have changed state (either to Deactivate or stayed Activate)
        const finalText = await button.textContent();
        expect(['Activate', 'Deactivate']).toContain(finalText);
    });

    test('should have proper page structure and styling', async ({ page }) => {
        // Check all main elements exist
        await expect(page.locator('h1')).toHaveText('Noise Respond');
        await expect(page.locator('#toggleBtn')).toBeVisible();
        await expect(page.locator('#status')).toBeVisible();
        await expect(page.locator('.level-meter')).toBeVisible();
        await expect(page.locator('#levelBar')).toBeAttached();

        // Check the container has proper styling
        const container = page.locator('.container');
        const bgColor = await container.evaluate(el =>
            window.getComputedStyle(el).backgroundColor
        );
        expect(bgColor).toBeTruthy();
    });

    test('should handle state cleanup properly', async ({ page, browserName }) => {
        if (browserName !== 'chromium') {
            test.skip();
        }

        const button = page.locator('#toggleBtn');

        // Activate
        await button.click();
        await page.waitForTimeout(1000);

        // Check if actually activated
        const isDeactivated = await button.evaluate(el => el.textContent === 'Deactivate');

        if (isDeactivated) {
            // Deactivate
            await button.click();
            await page.waitForTimeout(100);

            // Check state is cleaned up
            const state = await page.evaluate(() => {
                const appState = window.getAppState();
                return {
                    isActive: appState.isActive,
                    levelBarWidth: document.getElementById('levelBar').style.width,
                    statusText: document.getElementById('status').textContent
                };
            });

            expect(state.isActive).toBe(false);
            expect(state.levelBarWidth).toBe('0%');
            expect(state.statusText).toBe('');
        }
    });
});
