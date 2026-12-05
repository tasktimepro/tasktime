import { expect, test } from '@playwright/test';

test.describe('Hosted email attempt durability', () => {

    test.beforeEach(async ({ page }) => {
        // Model a busy browser: non-IDB work may complete after auto-commit.
        await page.addInitScript(() => {
            const digest = crypto.subtle.digest.bind(crypto.subtle);
            crypto.subtle.digest = async (...args) => {
                await new Promise(resolve => setTimeout(resolve, 10));
                return digest(...args);
            };
        });
    });

    test('releases an attempt when the Worker confirms that no send started', async ({ page }) => {

        await page.route('**/email/attempt/status', route => route.fulfill({
            status: 404,
            contentType: 'application/json',
            body: JSON.stringify({ version: 1, code: 'ATTEMPT_NOT_FOUND' }),
        }));
        await page.goto('/');
        const result = await page.evaluate(async () => {
            const storage = await import('/src/utils/emailAttemptStorage.ts');
            const lifecycle = { provider: 'google-drive', generation: 1, sessionId: 'browser-email-release' };
            const attemptId = crypto.randomUUID();
            await storage.storeEmailAttempt({
                lifecycle,
                attemptId,
                sendType: 'invoice',
                idempotencyKey: attemptId,
                documentId: 'browser-email-release',
                serializedPayload: '{}',
                documentSnapshot: { id: 'browser-email-release' },
            });
            const { checkEmailAttemptStatus } = await import('/src/utils/emailService.ts');
            const errorTypes = [];
            for (let check = 0; check < 2; check += 1) {
                try {
                    await checkEmailAttemptStatus({ sessionId: lifecycle.sessionId, billingLifecycle: lifecycle, attemptId });
                } catch (error) {
                    errorTypes.push(error.type);
                }
            }
            return { errorTypes, records: await storage.listBoundEmailAttempts(lifecycle) };
        });

        expect(result.errorTypes).toEqual(['attempt_not_found', 'attempt_not_found']);
        expect(result.records).toHaveLength(1);
        expect(result.records[0].state).toBe('rejected');
    });

    test('recovers confirmed delivery after reload and invoice sync normalisation', async ({ page }) => {

        await page.goto('/');
        await page.waitForFunction(() => window.__TASKTIME_STORE__?.isReady);
        const lifecycle = { provider: 'google-drive', generation: 1, sessionId: 'browser-email-completed' };
        const invoice = {
            id: 'browser-email-completed', invoiceNumber: 'INV-BROWSER', status: 'sent',
            clientId: 'fixture-client', projectId: null, businessInfo: null, projectBreakdowns: [],
            date: '2026-12-01', items: [{ description: 'Work', quantity: 1, rate: 100, amount: 100 }],
            subtotal: 100, total: 100, currency: 'EUR',
        };
        const attemptId = await page.evaluate(async ({ lifecycle, invoice }) => {
            const storage = await import('/src/utils/emailAttemptStorage.ts');
            const { getCurrentInvoiceHtmlContent } = await import('/src/utils/pdfUtils.ts');
            const { objectToYMap } = await import('/src/stores/yjs/entityUtils.ts');
            const store = window.__TASKTIME_STORE__;
            store.invoices.set(invoice.id, objectToYMap(invoice));
            await store.docManager.flushPersistence();
            const html = getCurrentInvoiceHtmlContent(invoice);
            const attemptId = crypto.randomUUID();
            await storage.storeEmailAttempt({
                lifecycle,
                attemptId,
                sendType: 'invoice',
                idempotencyKey: attemptId,
                documentId: invoice.id,
                serializedPayload: '{}',
                documentSnapshot: invoice,
                matchesAttachment: candidate => getCurrentInvoiceHtmlContent(candidate) === html,
            });
            await storage.updateEmailAttemptState(attemptId, lifecycle, 'completed');
            return attemptId;
        }, { lifecycle, invoice });
        await page.reload();
        await page.waitForFunction(() => window.__TASKTIME_STORE__?.isReady);
        const result = await page.evaluate(async ({ lifecycle, invoice, attemptId }) => {
            const storage = await import('/src/utils/emailAttemptStorage.ts');
            const synced = window.__TASKTIME_STORE__.invoices.get(invoice.id).toJSON();
            const check = record => storage.validateBoundEmailAttemptDocumentSnapshot(attemptId, lifecycle, record);
            const unchanged = await check(synced);
            const edited = await check({ ...synced, total: 101 });
            const applied = await storage.markEmailAttemptMetadataApplied(attemptId, lifecycle);
            return { synced, unchanged, edited, applied, records: await storage.listBoundEmailAttempts(lifecycle) };
        }, { lifecycle, invoice, attemptId });

        expect(result.synced).not.toEqual(invoice);
        expect(result.unchanged).toBe('match');
        expect(result.edited).toBe('mismatch');
        expect(result.applied).toBe(true);
        expect(result.records).toHaveLength(1);
        expect(result.records[0].state).toBe('completed');
        expect(result.records[0].metadataAppliedAt).toEqual(expect.any(Number));
    });
    test('defers automatic status checks while another tab is sending the same attempt', async ({ page, context }) => {
        const attemptId = 'f85f92e3-1584-4d77-8292-3a9977adcf99';
        const statusRequests = [];
        await context.route('**/email/attempt/status', route => {
            statusRequests.push(route.request().url());
            return route.abort();
        });
        await page.goto('/');
        await page.evaluate(attempt => new Promise(resolve => {
            void navigator.locks.request(`tasktime-email-attempt:${attempt}`, async () => {
                await new Promise(release => {
                    window.releaseEmailTestLock = release;
                    resolve();
                });
            });
        }), attemptId);
        const otherTab = await context.newPage();
        try {
            await otherTab.goto('/');
            const errorType = await otherTab.evaluate(async attempt => {
                const { checkEmailAttemptStatus } = await import('/src/utils/emailService.ts');
                try {
                    await checkEmailAttemptStatus({
                        sessionId: 'cross-tab-test',
                        billingLifecycle: { provider: 'google-drive', generation: 1, sessionId: 'cross-tab-test' },
                        attemptId: attempt,
                    });
                } catch (error) {
                    return error.type;
                }
            }, attemptId);
            expect(errorType).toBe('pending');
            expect(statusRequests).toEqual([]);
        } finally {
            await page.evaluate(() => window.releaseEmailTestLock());
            await otherTab.close();
        }
    });

});
