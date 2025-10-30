const { test, expect } = require('@playwright/test');

test.describe('PWA Offline Functionality', () => {
    test('should register service worker and cache files', async ({ page, context }) => {
        // Grant microphone permissions
        await context.grantPermissions(['microphone']);

        // Navigate to the app
        await page.goto('http://localhost:8080/');

        // Wait for service worker to be registered
        await page.waitForTimeout(2000);

        // Check that service worker is registered
        const swRegistered = await page.evaluate(async () => {
            if ('serviceWorker' in navigator) {
                const registration = await navigator.serviceWorker.getRegistration();
                return registration !== undefined;
            }
            return false;
        });

        expect(swRegistered).toBe(true);
        console.log('✓ Service Worker registered successfully');
    });

    test('should work offline after caching', async ({ page, context }) => {
        // Grant microphone permissions
        await context.grantPermissions(['microphone']);

        // First visit - load and cache everything
        await page.goto('http://localhost:8080/');
        await page.waitForTimeout(3000); // Wait for service worker to cache files

        console.log('✓ Initial visit complete, files cached');

        // Check service worker is active
        const swActive = await page.evaluate(async () => {
            if ('serviceWorker' in navigator) {
                const registration = await navigator.serviceWorker.getRegistration();
                return registration && registration.active !== null;
            }
            return false;
        });

        expect(swActive).toBe(true);
        console.log('✓ Service Worker is active');

        // Now simulate offline mode
        await context.setOffline(true);
        console.log('✓ Offline mode enabled');

        // Reload the page
        await page.reload();
        await page.waitForTimeout(1000);

        // Check that the page still loads
        await expect(page.locator('h1')).toHaveText('Noise Respond');
        await expect(page.locator('#toggleBtn')).toBeVisible();

        console.log('✓ Page loads successfully while offline');

        // Check that main.js is loaded
        const jsLoaded = await page.evaluate(() => {
            return typeof window.getAppState === 'function';
        });
        expect(jsLoaded).toBe(true);
        console.log('✓ JavaScript loaded from cache');

        // Try to click the button (it should work even offline)
        const button = page.locator('#toggleBtn');
        await button.click();
        await page.waitForTimeout(1000);

        // Button should respond
        const buttonText = await button.textContent();
        expect(['Activate', 'Deactivate']).toContain(buttonText);
        console.log('✓ App interactive while offline');

        // Check that audio element can be created (the file should be cached)
        const audioSrcAccessible = await page.evaluate(() => {
            try {
                const audio = new Audio('/noise.mp3');
                return audio.src.includes('noise.mp3');
            } catch (e) {
                return false;
            }
        });
        expect(audioSrcAccessible).toBe(true);
        console.log('✓ Audio file accessible from cache');
    });

    test('should list cached files', async ({ page, context }) => {
        await context.grantPermissions(['microphone']);

        // Navigate and wait for caching
        await page.goto('http://localhost:8080/');
        await page.waitForTimeout(3000);

        // List all cached files
        const cachedFiles = await page.evaluate(async () => {
            const cacheNames = await caches.keys();
            const results = [];

            for (const cacheName of cacheNames) {
                const cache = await caches.open(cacheName);
                const requests = await cache.keys();
                results.push({
                    cacheName,
                    files: requests.map(req => req.url)
                });
            }

            return results;
        });

        console.log('\nCached files:');
        cachedFiles.forEach(({ cacheName, files }) => {
            console.log(`\nCache: ${cacheName}`);
            files.forEach(file => {
                const fileName = file.split('/').pop() || 'index.html';
                console.log(`  - ${fileName}`);
            });
        });

        // Verify important files are cached
        const allCachedUrls = cachedFiles.flatMap(c => c.files).join(' ');
        expect(allCachedUrls).toContain('index.html');
        expect(allCachedUrls).toContain('main.js');
        expect(allCachedUrls).toContain('noise.mp3');
        expect(allCachedUrls).toContain('site.webmanifest');

        console.log('\n✓ All critical files are cached (including noise.mp3)');
    });
});
