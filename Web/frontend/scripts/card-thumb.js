// Dashboard card thumbnail: a small map of the board's layout, drawn from the
// `layout` summary the dashboards list sends ({ columns, widgets: [{type,x,y,w,h}] }).
// No data is fetched; each widget is a box with a glyph for its type, so the
// card shows the board's shape at a glance. SVG built with createElementNS only.
// ThumbShapes is pure and covered by tests/card-thumb.test.mjs.
(function (pRoot)
{
    const ASPECT = 0.5;  // thumbnail height / width; taller boards are cropped to the top
    const GAP = 0.35;    // grid units between boxes

    // Which family a widget type draws as
    const FAMILY = {
        kpi: "number", gauge: "number",
        line: "line", bar: "bar", pie: "pie", status: "status",
        table: "table", text: "text", label: "label",
    };

    /**
     * Boxes to draw, in grid units, plus the viewBox size.
     * @param {{ columns: number, widgets: { type: string, x: number, y: number, w: number, h: number }[] } | null | undefined} pLayout
     * @returns {{ width: number, height: number, boxes: { family: string, x: number, y: number, w: number, h: number }[] } | null}
     */
    function ThumbShapes(pLayout)
    {
        if (!pLayout || !Array.isArray(pLayout.widgets) || !pLayout.widgets.length) return null;
        const tmpCols = Number(pLayout.columns) > 0 ? Number(pLayout.columns) : 48;
        const tmpHeight = tmpCols * ASPECT;
        const tmpBoxes = pLayout.widgets
            .filter((pW) => pW && pW.y < tmpHeight)
            .map((pW) => ({
                family: FAMILY[pW.type] || "text",
                x: pW.x + GAP / 2,
                y: pW.y + GAP / 2,
                w: Math.max(0.5, pW.w - GAP),
                h: Math.max(0.5, Math.min(pW.h, tmpHeight - pW.y) - GAP),
            }));
        return tmpBoxes.length ? { width: tmpCols, height: tmpHeight, boxes: tmpBoxes } : null;
    }

    const SVG_NS = "http://www.w3.org/2000/svg";

    function El(pTag, pAttrs)
    {
        const tmpEl = document.createElementNS(SVG_NS, pTag);
        Object.entries(pAttrs).forEach(([pKey, pVal]) => tmpEl.setAttribute(pKey, String(pVal)));
        return tmpEl;
    }

    // A small mark inside the box that says what kind of widget it is
    function Glyph(pBox)
    {
        const { x, y, w, h, family } = pBox;
        const tmpPad = Math.min(w, h) * 0.22;
        const l = x + tmpPad, r = x + w - tmpPad, t = y + tmpPad, b = y + h - tmpPad;
        const cls = { class: "thumb-glyph" };
        if (family === "line")
        {
            const tmpPts = [0, 0.55, 0.3, 0.75, 0.2, 0.6, 1].map((pV, i, a) => `${l + (r - l) * (i / (a.length - 1))},${b - (b - t) * pV}`);
            return El("polyline", { ...cls, points: tmpPts.join(" "), fill: "none" });
        }
        if (family === "bar")
        {
            const tmpG = El("g", cls);
            const tmpN = 4, tmpBw = (r - l) / (tmpN * 1.6);
            [0.55, 0.9, 0.4, 0.7].forEach((pV, i) =>
            {
                const tmpX = l + i * ((r - l - tmpBw) / (tmpN - 1));
                tmpG.appendChild(El("rect", { x: tmpX, y: b - (b - t) * pV, width: tmpBw, height: (b - t) * pV }));
            });
            return tmpG;
        }
        if (family === "pie")
        {
            const tmpR = Math.min(r - l, b - t) / 2;
            return El("circle", { ...cls, cx: (l + r) / 2, cy: (t + b) / 2, r: tmpR * 0.8, fill: "none" });
        }
        if (family === "number") return El("rect", { ...cls, x: l, y: b - (b - t) * 0.45, width: (r - l) * 0.55, height: (b - t) * 0.45, rx: 0.3 });
        if (family === "table" || family === "status")
        {
            const tmpG = El("g", cls);
            const tmpRows = Math.max(2, Math.min(5, Math.floor(h / 2)));
            for (let i = 0; i < tmpRows; i += 1)
            {
                const tmpY = t + (b - t) * (i / Math.max(1, tmpRows - 1));
                tmpG.appendChild(El("line", { x1: l, y1: tmpY, x2: r, y2: tmpY }));
            }
            return tmpG;
        }
        if (family === "label") return El("rect", { ...cls, x: l, y: (t + b) / 2 - (b - t) * 0.2, width: (r - l) * 0.35, height: (b - t) * 0.4, rx: 0.2 });
        return null; // text is just the box
    }

    /**
     * @param {Parameters<typeof ThumbShapes>[0]} pLayout
     * @returns {SVGSVGElement | null}
     */
    function BuildThumb(pLayout)
    {
        const tmpShapes = ThumbShapes(pLayout);
        if (!tmpShapes) return null;
        const tmpSvg = El("svg", {
            class: "card-thumb",
            viewBox: `0 0 ${tmpShapes.width} ${tmpShapes.height}`,
            preserveAspectRatio: "xMidYMin meet",
            "aria-hidden": "true",
            focusable: "false",
        });
        tmpShapes.boxes.forEach((pBox) =>
        {
            const tmpG = El("g", { class: `thumb-box is-${pBox.family}` });
            tmpG.appendChild(El("rect", { x: pBox.x, y: pBox.y, width: pBox.w, height: pBox.h, rx: 0.5 }));
            const tmpGlyph = Glyph(pBox);
            if (tmpGlyph) tmpG.appendChild(tmpGlyph);
            tmpSvg.appendChild(tmpG);
        });
        return tmpSvg;
    }

    const tmpApi = { ThumbShapes, BuildThumb };
    if (typeof module !== "undefined" && module.exports) module.exports = tmpApi;
    else pRoot.HiBeamThumb = tmpApi;
})(typeof window !== "undefined" ? window : globalThis);
