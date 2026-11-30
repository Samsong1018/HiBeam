// ============================================================
// Board rendering for the MCP server and the APP2 report command
// Opens /view/<id> in headless Chromium with a session cookie, lets the
// real client code fetch the data and draw every widget, then captures
// the #board element as a PNG (ScreenshotBoard) or a one-page PDF
// (ExportBoardPdf). Nothing is re-rendered on the server: the reader sees
// exactly what a person opening the link sees.
//
// Playwright is an optional dependency, loaded only when a render is
// asked for, so the rest of the MCP server works without it.
// ============================================================

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 375, height: 812 } };
const RENDER_TIMEOUT_MS = 30000;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const INSTALL_COMMAND = 'npx playwright install --only-shell chromium';

async function LoadChromium()
{
    try
    {
        const { chromium } = await import('playwright');
        return chromium;
    }
    catch
    {
        throw new Error(`Playwright isn't installed. Run: npm install playwright && ${INSTALL_COMMAND}`);
    }
}

async function LaunchBrowser()
{
    const tmpChromium = await LoadChromium();
    try
    {
        return await tmpChromium.launch({ headless: true });
    }
    catch (pErr)
    {
        throw new Error(`Chromium isn't installed or couldn't start (${pErr.message.split('\n')[0]}). Run: ${INSTALL_COMMAND}`);
    }
}

/** Starts and closes a headless browser. Throws the install message if that isn't possible. */
export async function CheckBrowser()
{
    const tmpBrowser = await LaunchBrowser();
    await tmpBrowser.close();
}

// Opens the board and waits until it has drawn. Calls pCapture(page, context), closes the browser after.
async function WithBoardPage({ baseUrl, cookie, id, viewport = 'desktop', colorScheme = 'light', scale = 1 }, pCapture)
{
    if (!ID_RE.test(id)) throw new Error('That is not a valid dashboard id.');

    const tmpBrowser = await LaunchBrowser();

    try
    {
        const tmpContext = await tmpBrowser.newContext({
            viewport: VIEWPORTS[viewport],
            deviceScaleFactor: scale,
            colorScheme,
            // charts and tile entrances skip their animations, so the first paint is the final one
            reducedMotion: 'reduce',
        });
        if (cookie)
        {
            const [tmpName, ...tmpRest] = cookie.split('=');
            await tmpContext.addCookies([{ name: tmpName, value: tmpRest.join('='), url: baseUrl }]);
        }

        const tmpPage = await tmpContext.newPage();
        const tmpNotes = [];
        tmpPage.on('pageerror', (pErr) => tmpNotes.push(`Page error: ${pErr.message}`));

        await tmpPage.goto(`${baseUrl}/view/${encodeURIComponent(id)}`, { waitUntil: 'domcontentloaded', timeout: RENDER_TIMEOUT_MS });
        await tmpPage.waitForFunction(
            () => document.documentElement.dataset.boardRendered === 'true' || location.pathname === '/login',
            null,
            { timeout: RENDER_TIMEOUT_MS },
        ).catch(() => { throw new Error(`The board didn't finish rendering within ${RENDER_TIMEOUT_MS / 1000}s.`); });

        if (new URL(tmpPage.url()).pathname === '/login') throw new Error('The viewer sent the session to the login page. Check HIBEAM_USERNAME/HIBEAM_PASSWORD.');
        const tmpFatal = await tmpPage.locator('.view-fatal h1').textContent({ timeout: 500 }).catch(() => null);
        if (tmpFatal) throw new Error(`The viewer shows "${tmpFatal}" for ${id}.`);

        // web fonts and Chart.js's resize pass settle before the capture. The sticky site
        // header (and any toast) is hidden, or the scrolling capture paints it over the board.
        await tmpPage.evaluate(async () =>
        {
            for (const tmpEl of document.querySelectorAll('body *'))
            {
                const tmpPos = getComputedStyle(tmpEl).position;
                if ((tmpPos === 'fixed' || tmpPos === 'sticky') && !tmpEl.closest('#board')) tmpEl.style.visibility = 'hidden';
            }
            await document.fonts.ready;
            await new Promise((pResolve) => requestAnimationFrame(() => requestAnimationFrame(pResolve)));
        });

        // widgets showing an error or empty state, so the reader doesn't have to spot them in the image
        const tmpProblems = await tmpPage.$$eval('#board .widget-message', (pEls) => pEls.map((pEl) =>
        {
            const tmpLabel = pEl.closest('article.widget')?.getAttribute('aria-label') || 'Widget';
            const tmpText = pEl.innerText.replace(/\s*Try again\s*$/, '').replace(/\s+/g, ' ').trim();
            return `${tmpLabel}: ${tmpText}`;
        }));

        const tmpPng = await tmpPage.locator('#board').screenshot({ type: 'png', animations: 'disabled' });
        const tmpBox = await tmpPage.locator('#board').boundingBox();
        return await pCapture({ png: tmpPng, box: tmpBox, context: tmpContext, notes: [...tmpProblems, ...tmpNotes] });
    }
    finally
    {
        await tmpBrowser.close();
    }
}

// pOpts: { baseUrl, cookie: 'sid=...' | null, id, viewport: 'desktop'|'mobile', colorScheme: 'light'|'dark', scale: 1|2 }
// Returns { png: Buffer, notes: string[] }.
export async function ScreenshotBoard(pOpts)
{
    return WithBoardPage(pOpts, async ({ png, notes }) => ({ png, notes }));
}

// The board as one PDF page sized to the board, the same picture the viewer's Export makes.
// pOpts as ScreenshotBoard; scale defaults to 2 so text stays sharp when zoomed.
// Returns { pdf: Buffer, notes: string[] }.
export async function ExportBoardPdf(pOpts)
{
    return WithBoardPage({ scale: 2, ...pOpts }, async ({ png, box, context, notes }) =>
    {
        const tmpW = Math.ceil(box.width);
        const tmpH = Math.ceil(box.height);
        const tmpPage = await context.newPage();
        await tmpPage.setContent(
            `<!doctype html><style>@page{margin:0}html,body{margin:0;padding:0;overflow:hidden}img{display:block;width:${tmpW}px;height:${tmpH}px}</style>`
            + `<img alt="" src="data:image/png;base64,${png.toString('base64')}">`,
        );
        const tmpPdf = await tmpPage.pdf({ width: `${tmpW}px`, height: `${tmpH}px`, printBackground: true, pageRanges: '1' });
        return { pdf: tmpPdf, notes };
    });
}
