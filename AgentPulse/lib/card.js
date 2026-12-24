import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {kimiMonthlyComposition, PROVIDER_IDS, PROVIDER_NAMES, quotaRatio} from './usage.js';

const MIN_COLUMN_WIDTH = 210;
const MAX_COLUMN_WIDTH = 480;
const MIN_HEIGHT = 210;
const MAX_HEIGHT = 520;
const CARD_PADDING = 5;
const HORIZONTAL_PADDING = CARD_PADDING * 2;
const PROVIDER_SPACING = 8;
const POSITION_GRID = 40;
const DIAL_SIZE = 76;
const PROVIDER_GAP = 3;
const CLOUD_GAP = 2;
const COMPACT_VALUE_WIDTH = 58;
const KIMI_DIAL_OFFSET = 6;
const FIVE_HOURS = 5 * 3600 * 1000;
const SEVEN_DAYS = 7 * 24 * 3600 * 1000;
const KIMI_ARC_COLOR = [74, 144, 255];
const NEEDLE_COLORS = [
    [250, 176, 84],
    [79, 209, 197],
];
const SEGMENT_COLORS = {
    green: [140, 255, 176],
    amber: [255, 196, 107],
};
const TAU = Math.PI * 2;
const LOGO_WIDTH = 44;
const LOGO_HEIGHT = 44;
const LOGO_FRAME_MS = 33;
const LOGO_CYCLE_MS = 4000;
const WHALE_JUMP = 5;
const DEEPSEEK_ICON = Gio.FileIcon.new(Gio.File.new_for_uri(
    import.meta.url.replace(/\/lib\/card\.js(?:[?#].*)?$/, '/assets/deepseek.svg')));

function smoothStep(value) {
    const clamped = Math.max(0, Math.min(1, value));
    return clamped * clamped * (3 - 2 * clamped);
}

// Whole-cell eye targets: left, up-left, up-right, right, centre, then blink.
const EYE_KEYS = [
    [0.00, 0, 0],
    [0.08, -2, 0],
    [0.20, -2, 0],
    [0.30, -2, -2],
    [0.40, -2, -2],
    [0.50, 2, -2],
    [0.60, 2, -2],
    [0.70, 2, 0],
    [0.80, 2, 0],
    [0.88, 0, 0],
    [1.00, 0, 0],
];

function eyeShift(phase) {
    for (let index = 0; index < EYE_KEYS.length - 1; index++) {
        const [start, startX, startY] = EYE_KEYS[index];
        const [end, endX, endY] = EYE_KEYS[index + 1];
        if (phase < start || phase > end)
            continue;
        const progress = end === start ? 0 : smoothStep((phase - start) / (end - start));
        return {
            x: Math.round(startX + (endX - startX) * progress),
            y: Math.round(startY + (endY - startY) * progress),
        };
    }
    return {x: 0, y: 0};
}

// Repaint only while the logo is on screen: hidden cards and overview mode
// must not keep waking the shell for animation frames.
function animateActor(actor, frame) {
    let sourceId = 0;
    const start = () => {
        if (sourceId)
            return;
        sourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LOGO_FRAME_MS, () => {
            frame();
            return GLib.SOURCE_CONTINUE;
        });
    };
    const stop = () => {
        if (!sourceId)
            return;
        GLib.source_remove(sourceId);
        sourceId = 0;
    };
    actor.connect('notify::mapped', () => {
        if (actor.mapped)
            start();
        else
            stop();
    });
    actor.connect('destroy', stop);
    if (actor.mapped)
        start();
}

function animateDrawing(drawing) {
    animateActor(drawing, () => drawing.queue_repaint());
}

function whaleLift(phase) {
    if (phase >= 0.08 && phase < 0.16)
        return -Math.round(smoothStep((phase - 0.08) / 0.08));
    if (phase >= 0.16 && phase < 0.52) {
        const progress = (phase - 0.16) / 0.36;
        return Math.round(-1 + (WHALE_JUMP + 1) * 4 * progress * (1 - progress));
    }
    if (phase >= 0.52 && phase < 0.60)
        return -Math.round(1 - smoothStep((phase - 0.52) / 0.08));
    return 0;
}

// Layout used by Kimi: the mascot is overlaid at the top-left while the dial
// block is centred in the whole content area. BinLayout/FixedLayout do not
// provide that combination reliably for St widgets.
const OverlayLayout = GObject.registerClass(class extends Clutter.LayoutManager {
    vfunc_get_preferred_width(container, forHeight) {
        return container.overlayContent?.get_preferred_width(forHeight) ?? [0, 0];
    }

    vfunc_get_preferred_height(container, forWidth) {
        return container.overlayContent?.get_preferred_height(forWidth) ?? [0, 0];
    }

    vfunc_allocate(container, box) {
        const width = box.x2 - box.x1;
        const height = box.y2 - box.y1;
        const content = container.overlayContent;
        if (content) {
            const [, contentHeight] = content.get_preferred_height(width);
            const centred = Math.round((height - contentHeight) / 2);
            const yOffset = Math.min(Math.max(0, centred + KIMI_DIAL_OFFSET),
                Math.max(0, height - contentHeight));
            const childBox = new Clutter.ActorBox();
            childBox.x1 = box.x1;
            childBox.y1 = box.y1 + yOffset;
            childBox.x2 = box.x2;
            childBox.y2 = childBox.y1 + contentHeight;
            content.allocate(childBox);
        }
        const mascot = container.overlayMascot;
        if (mascot) {
            const mascotBox = new Clutter.ActorBox();
            mascotBox.x1 = box.x1;
            mascotBox.y1 = box.y1;
            mascotBox.x2 = box.x1 + LOGO_WIDTH;
            mascotBox.y2 = box.y1 + LOGO_HEIGHT;
            mascot.allocate(mascotBox);
        }
    }
});

function verticalBox(styleClass = '', spacing = 0) {    return new St.Widget({
        style_class: styleClass,
        layout_manager: new Clutter.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            spacing,
        }),
        x_expand: true,
    });
}

function horizontalBox(styleClass = '', spacing = 10) {
    return new St.Widget({
        style_class: styleClass,
        layout_manager: new Clutter.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            spacing,
        }),
        x_expand: true,
    });
}

function readoutRow() {
    return new St.Widget({
        layout_manager: new Clutter.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            spacing: 4,
        }),
        x_align: Clutter.ActorAlign.CENTER,
    });
}

function label(text, styleClass = '', expand = false, align = Clutter.ActorAlign.START) {
    return new St.Label({
        text,
        style_class: styleClass,
        x_expand: expand,
        x_align: align,
        y_align: Clutter.ActorAlign.CENTER,
    });
}

function formatTokens(value) {
    if (value >= 1e9)
        return `${(value / 1e9).toFixed(value >= 1e10 ? 1 : 2)}B`;
    if (value >= 1e6)
        return `${(value / 1e6).toFixed(value >= 1e7 ? 1 : 2)}M`;
    if (value >= 1e3)
        return `${(value / 1e3).toFixed(value >= 1e4 ? 1 : 2)}K`;
    return Number.isInteger(value) ? String(value) : formatAmount(value);
}

function formatAmount(value) {
    return Number(value).toFixed(2);
}

function formatTime(timestamp) {
    if (!timestamp)
        return '—';
    const date = new Date(timestamp);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function formatReset(timestamp) {
    if (!timestamp)
        return '';
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}/${date.getDate()} ${formatTime(timestamp)} 重置`;
}

function formatShortReset(timestamp) {
    if (!timestamp)
        return '';
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}/${date.getDate()}`;
}

function quotaDetail(window, ratio) {
    if (window.remaining !== null && window.limit !== null)
        return `剩余 ${formatTokens(window.remaining)} / ${formatTokens(window.limit)}`;
    if (window.used !== null && window.limit !== null)
        return `已用 ${formatTokens(window.used)} / ${formatTokens(window.limit)}`;
    if (ratio !== null)
        return `剩余 ${Math.round((1 - ratio) * 100)}%`;
    return '接口未提供可计算的用量比例';
}

function windowDuration(window) {
    if (window.id === 'limit_5h')
        return FIVE_HOURS;
    const match = /^[A-Za-z_]+_(\d+)_\d+$/.exec(window.id);
    if (match?.[1] === '3')
        return FIVE_HOURS;
    if (match?.[1] === '6')
        return SEVEN_DAYS;
    return null;
}

function timeLeftRatio(window) {
    const duration = windowDuration(window);
    if (duration === null || !window.resetAt)
        return null;
    const elapsed = (Date.now() - (window.resetAt - duration)) / duration;
    return Math.max(0, Math.min(1, 1 - elapsed));
}

function monthlyTimeLeftRatio(window) {
    if (!window.resetAt)
        return null;
    const reset = new Date(window.resetAt);
    const start = new Date(reset);
    const resetDay = reset.getDate();
    start.setDate(1);
    start.setMonth(start.getMonth() - 1);
    const daysInStartMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    start.setDate(Math.min(resetDay, daysInStartMonth));
    const duration = window.resetAt - start.getTime();
    if (duration <= 0)
        return null;
    const elapsed = (Date.now() - start.getTime()) / duration;
    return Math.max(0, Math.min(1, 1 - elapsed));
}

function createDial(window, needleIndex, size = DIAL_SIZE, monthly = null) {
    const ratio = monthly?.totalRatio ?? quotaRatio(window);
    const timeLeft = monthly ? monthlyTimeLeftRatio(window) : timeLeftRatio(window);
    const timeElapsed = timeLeft === null ? null : 1 - timeLeft;
    const needle = NEEDLE_COLORS[needleIndex % NEEDLE_COLORS.length];
    const canvasWidth = size + (monthly ? 32 : 0);
    const canvasHeight = size + 16;
    const container = new St.Widget({
        layout_manager: new Clutter.BinLayout(),
        width: canvasWidth,
        height: canvasHeight,
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
    });
    const drawing = new St.DrawingArea({width: canvasWidth, height: canvasHeight});
    drawing.connect('repaint', area => {
        const [width, height] = area.get_surface_size();
        const context = area.get_context();
        const foreground = area.get_theme_node().get_foreground_color();
        const red = foreground.red / 255;
        const green = foreground.green / 255;
        const blue = foreground.blue / 255;
        const centerX = width / 2;
        const centerY = height / 2;
        const radius = Math.max(1, size / 2 - 8);
        const usageMarkers = [];
        context.setSourceRGBA(red, green, blue, 0.025);
        context.arc(centerX, centerY, Math.max(1, radius - 5), 0, TAU);
        context.fill();
        context.setLineWidth(5);
        context.setSourceRGBA(red, green, blue, 0.10);
        context.arc(centerX, centerY, radius, 0, TAU);
        context.stroke();
        const timeRadius = Math.max(1, radius - 7);
        context.setLineWidth(2);
        context.setSourceRGBA(red, green, blue, 0.08);
        context.arc(centerX, centerY, timeRadius, 0, TAU);
        context.stroke();
        if (timeElapsed !== null && timeElapsed > 0) {
            const endAngle = -Math.PI / 2 + TAU * timeElapsed;
            context.setSourceRGBA(needle[0] / 255, needle[1] / 255, needle[2] / 255, 0.08);
            context.moveTo(centerX, centerY);
            context.arc(centerX, centerY, timeRadius, -Math.PI / 2, endAngle);
            context.closePath();
            context.fill();
            context.setLineWidth(2.5);
            context.setSourceRGBA(needle[0] / 255, needle[1] / 255, needle[2] / 255, 0.88);
            context.arc(centerX, centerY, timeRadius, -Math.PI / 2, endAngle);
            context.stroke();
        }
        if (ratio !== null && ratio > 0) {
            const segments = monthly ? [
                [0, monthly.agentRatio, null],
                [monthly.agentRatio, monthly.codingRatio, KIMI_ARC_COLOR],
            ] : [[0, ratio, KIMI_ARC_COLOR]];
            for (const [startRatio, segmentRatio, color] of segments) {
                if (segmentRatio <= 0)
                    continue;
                const segmentEndAngle = -Math.PI / 2 + TAU * (startRatio + segmentRatio);
                const gap = monthly ? 0.035 : 0;
                const startAngle = -Math.PI / 2 + TAU * startRatio + gap / 2;
                const endAngle = segmentEndAngle - gap / 2;
                if (endAngle <= startAngle)
                    continue;
                const segmentColor = color ?? [red * 255, green * 255, blue * 255];
                context.setLineCap(monthly ? Cairo.LINE_CAP_BUTT : Cairo.LINE_CAP_ROUND);
                context.setLineWidth(8);
                context.setSourceRGBA(segmentColor[0] / 255, segmentColor[1] / 255,
                    segmentColor[2] / 255, 0.08);
                context.arc(centerX, centerY, radius, startAngle, endAngle);
                context.stroke();
                context.setLineWidth(5);
                context.setSourceRGBA(segmentColor[0] / 255, segmentColor[1] / 255,
                    segmentColor[2] / 255, 0.96);
                context.arc(centerX, centerY, radius, startAngle, endAngle);
                context.stroke();
                context.setLineCap(Cairo.LINE_CAP_BUTT);
                if (monthly) {
                    usageMarkers.push({
                        angle: segmentEndAngle, ratio: segmentRatio, color: segmentColor,
                    });
                }
            }
            if (!monthly) {
                const endAngle = -Math.PI / 2 + TAU * ratio;
                const endX = centerX + Math.cos(endAngle) * radius;
                const endY = centerY + Math.sin(endAngle) * radius;
                context.setSourceRGBA(KIMI_ARC_COLOR[0] / 255, KIMI_ARC_COLOR[1] / 255,
                    KIMI_ARC_COLOR[2] / 255, 0.16);
                context.arc(endX, endY, 4.5, 0, TAU);
                context.fill();
                context.setSourceRGBA(KIMI_ARC_COLOR[0] / 255, KIMI_ARC_COLOR[1] / 255,
                    KIMI_ARC_COLOR[2] / 255, 0.98);
                context.arc(endX, endY, 2.4, 0, TAU);
                context.fill();
            }
        }
        const pointerRatio = timeElapsed ?? ratio;
        if (pointerRatio !== null) {
            const angle = -Math.PI / 2 + TAU * pointerRatio;
            const dirX = Math.cos(angle);
            const dirY = Math.sin(angle);
            const perpX = -dirY;
            const perpY = dirX;
            const tip = radius - 7;
            const baseHalf = 3.4;
            const tipHalf = 1.2;
            const baseX = centerX - dirX * 5;
            const baseY = centerY - dirY * 5;
            context.setSourceRGBA(needle[0] / 255, needle[1] / 255, needle[2] / 255, 0.14);
            context.arc(centerX, centerY, 8, 0, TAU);
            context.fill();
            context.setSourceRGBA(needle[0] / 255, needle[1] / 255, needle[2] / 255, 1);
            context.moveTo(baseX + perpX * baseHalf, baseY + perpY * baseHalf);
            context.lineTo(centerX + dirX * tip + perpX * tipHalf,
                centerY + dirY * tip + perpY * tipHalf);
            context.lineTo(centerX + dirX * tip - perpX * tipHalf,
                centerY + dirY * tip - perpY * tipHalf);
            context.lineTo(baseX - perpX * baseHalf, baseY - perpY * baseHalf);
            context.closePath();
            context.fillPreserve();
            context.setSourceRGBA(0.035, 0.045, 0.065, 0.82);
            context.setLineWidth(1.6);
            context.stroke();
            context.setSourceRGBA(0.035, 0.045, 0.065, 0.82);
            context.arc(centerX, centerY, 5.8, 0, TAU);
            context.fill();
            context.setSourceRGBA(needle[0] / 255, needle[1] / 255, needle[2] / 255, 1);
            context.arc(centerX, centerY, 4.6, 0, TAU);
            context.fill();
            context.setSourceRGBA(red, green, blue, 0.88);
            context.arc(centerX, centerY, 2.1, 0, TAU);
            context.fill();
        }
        for (const marker of usageMarkers) {
            const dirX = Math.cos(marker.angle);
            const dirY = Math.sin(marker.angle);
            const perpX = -dirY;
            const perpY = dirX;
            const [markerRed, markerGreen, markerBlue] = marker.color;
            context.setLineCap(Cairo.LINE_CAP_ROUND);
            context.moveTo(centerX + dirX * (radius - 3), centerY + dirY * (radius - 3));
            context.lineTo(centerX + dirX * (radius + 4), centerY + dirY * (radius + 4));
            context.setSourceRGBA(0.035, 0.045, 0.065, 0.92);
            context.setLineWidth(5);
            context.strokePreserve();
            context.setSourceRGBA(markerRed / 255, markerGreen / 255, markerBlue / 255, 0.98);
            context.setLineWidth(3);
            context.stroke();
            context.setLineCap(Cairo.LINE_CAP_BUTT);

            const text = `${Math.round(marker.ratio * 100)}%`;
            context.selectFontFace('monospace', Cairo.FONT_SLANT_NORMAL, Cairo.FONT_WEIGHT_BOLD);
            context.setFontSize(Math.max(8, Math.min(10, radius * 0.34)));
            const extents = context.textExtents(text);
            const clearance = Math.abs(dirX) * extents.width / 2 +
                Math.abs(dirY) * extents.height / 2;
            const labelDistance = radius + 4 + clearance;
            const labelX = centerX + dirX * labelDistance - perpX * 7;
            const labelY = centerY + dirY * labelDistance - perpY * 7;
            const textX = Math.max(2, Math.min(width - extents.width - 2,
                labelX - extents.width / 2));
            const textY = Math.max(extents.height + 1, Math.min(height - 2,
                labelY + extents.height / 2));
            context.moveTo(textX, textY);
            context.showText(text);
        }
    });
    container.add_child(drawing);
    return {container, ratio, timeLeft, needle};
}

function createDialColumn(window, index, size = DIAL_SIZE, fonts = null, monthly = null) {
    const sizes = fonts ?? {number: 24, time: 16, reset: 9, caption: 11};
    const column = verticalBox('agent-pulse-dial-column', 1);
    const {container, ratio, timeLeft, needle} = createDial(window, index, size, monthly);
    column.add_child(container);
    const usedLine = readoutRow();
    const usedCaption = label(monthly ? '月度已用' : '5H已用',
        'agent-pulse-dial-caption-small');
    usedCaption.set_style(`font-size: ${sizes.caption}px; ` +
        `color: rgba(${KIMI_ARC_COLOR[0]}, ${KIMI_ARC_COLOR[1]}, ${KIMI_ARC_COLOR[2]}, 0.62);`);
    usedLine.add_child(usedCaption);
    const used = label(ratio === null ? '—' : `${Math.round(ratio * 100)}%`,
        'agent-pulse-dial-number');
    used.set_style(`font-size: ${sizes.number}px; ` +
        `color: rgb(${KIMI_ARC_COLOR[0]}, ${KIMI_ARC_COLOR[1]}, ${KIMI_ARC_COLOR[2]}); ` +
        `text-shadow: 0 0 8px rgba(${KIMI_ARC_COLOR[0]}, ${KIMI_ARC_COLOR[1]}, ` +
        `${KIMI_ARC_COLOR[2]}, 0.45);`);
    usedLine.add_child(used);
    column.add_child(usedLine);
    if (timeLeft !== null) {
        const timeLine = readoutRow();
        const timeCaption = label('时间余', 'agent-pulse-dial-caption-small');
        timeCaption.set_style(`font-size: ${sizes.caption}px; ` +
            `color: rgba(${needle[0]}, ${needle[1]}, ${needle[2]}, 0.62);`);
        timeLine.add_child(timeCaption);
        const time = label(`${Math.round(timeLeft * 100)}%`, 'agent-pulse-dial-time');
        time.set_style(`font-size: ${sizes.time}px; ` +
            `color: rgb(${needle[0]}, ${needle[1]}, ${needle[2]}); ` +
            `text-shadow: 0 0 8px rgba(${needle[0]}, ${needle[1]}, ${needle[2]}, 0.45);`);
        timeLine.add_child(time);
        column.add_child(timeLine);
    }
    const reset = formatReset(window.resetAt);
    if (reset) {
        const resetLabel = label(reset, 'agent-pulse-kimi-reset', true, Clutter.ActorAlign.CENTER);
        resetLabel.set_style(`font-size: ${sizes.reset}px;`);
        column.add_child(resetLabel);
    }
    return column;
}

function createLegacyGauge(window) {
    const ratio = quotaRatio(window);
    const size = 96;
    const container = new St.Widget({
        style_class: 'agent-pulse-gauge',
        layout_manager: new Clutter.BinLayout(),
        width: size,
        height: size,
        x_align: Clutter.ActorAlign.START,
        y_align: Clutter.ActorAlign.CENTER,
    });
    const drawing = new St.DrawingArea({width: size, height: size});
    drawing.connect('repaint', area => {
        const [width, height] = area.get_surface_size();
        const context = area.get_context();
        const foreground = area.get_theme_node().get_foreground_color();
        const red = foreground.red / 255;
        const green = foreground.green / 255;
        const blue = foreground.blue / 255;
        const centerX = width / 2;
        const centerY = height / 2;
        const radius = Math.max(1, Math.min(width, height) / 2 - 5);
        context.setLineWidth(6);
        context.setSourceRGBA(red, green, blue, 0.14);
        context.arc(centerX, centerY, radius, 0, Math.PI * 2);
        context.stroke();
        if (ratio !== null && ratio > 0) {
            context.setSourceRGBA(red, green, blue, 0.88);
            context.arc(centerX, centerY, radius, -Math.PI / 2,
                -Math.PI / 2 + Math.PI * 2 * ratio);
            context.stroke();
        }
    });
    container.add_child(drawing);

    const value = verticalBox('agent-pulse-gauge-value');
    value.x_align = Clutter.ActorAlign.CENTER;
    value.y_align = Clutter.ActorAlign.CENTER;
    value.add_child(label(ratio === null ? '—' : `${Math.round(ratio * 100)}%`,
        'agent-pulse-gauge-number', false, Clutter.ActorAlign.CENTER));
    value.add_child(label('已用', 'agent-pulse-gauge-caption', false, Clutter.ActorAlign.CENTER));
    container.add_child(value);
    return container;
}

function createWhaleBadge() {
    const badge = new St.Widget({
        style_class: 'agent-pulse-deepseek-logo',
        layout_manager: new Clutter.BinLayout(),
        width: LOGO_WIDTH,
        height: LOGO_HEIGHT,
        x_align: Clutter.ActorAlign.START,
        y_align: Clutter.ActorAlign.CENTER,
    });
    const icon = new St.Icon({
        gicon: DEEPSEEK_ICON,
        icon_size: LOGO_WIDTH,
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
    });
    icon.set_style('color: #4d6bfe;');
    badge.add_child(icon);
    animateActor(badge, () => {
        const phase = (GLib.get_monotonic_time() / 1000 % LOGO_CYCLE_MS) / LOGO_CYCLE_MS;
        icon.translation_y = whaleLift(phase);
    });
    return badge;
}

function createKimiBlob() {
    const grid = 25;
    const diameter = 30;
    const drawing = new St.DrawingArea({
        width: LOGO_WIDTH,
        height: LOGO_HEIGHT,
        x_align: Clutter.ActorAlign.START,
        y_align: Clutter.ActorAlign.CENTER,
    });
    drawing.connect('repaint', area => {
        const [, height] = area.get_surface_size();
        const context = area.get_context();
        const phase = (GLib.get_monotonic_time() / 1000 % LOGO_CYCLE_MS) /
            LOGO_CYCLE_MS;
        const eye = eyeShift(phase);
        const blink = phase > 0.88 && phase < 0.96
            ? Math.sin((phase - 0.88) / 0.08 * Math.PI) : 0;
        const cx = diameter / 2;
        const cy = height / 2;
        const radius = diameter / 2 - 1;
        const haloRadius = diameter / 2;
        const halo = new Cairo.RadialGradient(cx, cy, radius * 0.85, cx, cy, haloRadius);
        halo.addColorStopRGBA(0, KIMI_ARC_COLOR[0] / 255, KIMI_ARC_COLOR[1] / 255,
            KIMI_ARC_COLOR[2] / 255, 0.16);
        halo.addColorStopRGBA(1, KIMI_ARC_COLOR[0] / 255, KIMI_ARC_COLOR[1] / 255,
            KIMI_ARC_COLOR[2] / 255, 0);
        context.setSource(halo);
        context.arc(cx, cy, haloRadius, 0, TAU);
        context.fill();
        const cell = diameter / grid;
        context.setSourceRGBA(KIMI_ARC_COLOR[0] / 255, KIMI_ARC_COLOR[1] / 255,
            KIMI_ARC_COLOR[2] / 255, 0.96);
        for (let gy = 0; gy < grid; gy++) {
            for (let gx = 0; gx < grid; gx++) {
                const nx = (gx + 0.5) / grid - 0.5;
                const ny = (gy + 0.5) / grid - 0.5;
                if (Math.hypot(nx, ny) > 0.46)
                    continue;
                context.rectangle(cx + nx * diameter - cell / 2,
                    cy + ny * diameter - cell / 2, cell * 0.96, cell * 0.96);
            }
        }
        context.fill();
        // Eyes live on the same 25x25 grid as the body: two 2x5 cell
        // rectangles that shift by whole cells, so they never look pasted on.
        const eyeRows = Math.max(0, 5 - Math.round(blink * 5));
        if (eyeRows > 0) {
            const eyeTop = 9 + Math.floor((5 - eyeRows) / 2) + eye.y;
            context.setSourceRGBA(0.92, 0.97, 1, 0.98);
            for (const baseX of [8, 15]) {
                for (let row = 0; row < eyeRows; row++) {
                    for (let column = 0; column < 2; column++) {
                        const gx = baseX + eye.x + column;
                        const gy = eyeTop + row;
                        context.rectangle(cx + ((gx + 0.5) / grid - 0.5) * diameter - cell / 2,
                            cy + ((gy + 0.5) / grid - 0.5) * diameter - cell / 2,
                            cell * 0.96, cell * 0.96);
                    }
                }
            }
            context.fill();
        }
    });
    animateDrawing(drawing);
    return drawing;
}

function createLedValue(text, color, spent, width = 86, compact = false, fontSize = 16) {
    const box = new St.Widget({
        style_class: compact
            ? 'agent-pulse-retro-number-box agent-pulse-retro-number-box-compact'
            : 'agent-pulse-retro-number-box',
        width,
        layout_manager: new Clutter.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            spacing: 0,
        }),
        x_align: Clutter.ActorAlign.END,
        y_align: Clutter.ActorAlign.CENTER,
    });
    box.add_child(new St.Widget({x_expand: true}));
    const classes = ['agent-pulse-retro-number'];
    if (spent)
        classes.push('agent-pulse-retro-spent');
    if (compact)
        classes.push('agent-pulse-retro-number-compact');
    const value = label(text, classes.join(' '), false, Clutter.ActorAlign.END);
    value.y_align = Clutter.ActorAlign.CENTER;
    value.set_style(`font-size: ${fontSize}px; ` +
        `color: rgb(${color[0]}, ${color[1]}, ${color[2]});`);
    box.add_child(value);
    return box;
}

function createCurrencyCell(currency, width) {
    const cell = new St.Widget({
        style_class: 'agent-pulse-currency-cell',
        width,
        layout_manager: new Clutter.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            spacing: 0,
        }),
    });
    cell.add_child(new St.Widget({x_expand: true}));
    const value = label(currency, 'agent-pulse-currency-text', false, Clutter.ActorAlign.CENTER);
    value.y_align = Clutter.ActorAlign.CENTER;
    cell.add_child(value);
    cell.add_child(new St.Widget({x_expand: true}));
    return cell;
}

export class AgentCard {
    constructor(settings, {onGeometryChange = null} = {}) {
        this._settings = settings;
        this._onGeometryChange = onGeometryChange;
        this._providerRows = new Map();
        this._snapshots = new Map();
        this._press = null;
        this._applyingGeometry = false;
        this._overviewVisible = false;
        this._onTop = settings.get_boolean('on-top');
        this._destroyed = false;
        this._settingsSignals = [];
        this._interfaceSettings = new Gio.Settings({schema: 'org.gnome.desktop.interface'});
        this._interfaceSignal = this._interfaceSettings.connect('changed::color-scheme', () => this._applyTheme());

        this.actor = new St.Widget({
            style_class: 'agent-pulse-card',
            reactive: true,
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.START,
        });
        this._content = verticalBox('agent-pulse-content', 6);
        this._content.y_expand = true;
        this.actor.add_child(this._content);
        this._buildBody();
        this._buildResizeHandle();
        this._mappedSignal = this.actor.connect('notify::mapped', () => {
            if (this.actor.mapped)
                this._applyGeometry();
        });
        this._stageSignal = global.stage.connect('captured-event',
            (_stage, event) => this._handleCapturedEvent(event));
        this._connectSettings();
        this._applyLayer();
        this._applyTheme();
        this._applyGeometry();
        this._updateVisibility();
    }

    destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;
        this._press = null;
        if (this._stageSignal)
            global.stage.disconnect(this._stageSignal);
        this._stageSignal = 0;
        if (this._mappedSignal)
            this.actor.disconnect(this._mappedSignal);
        this._mappedSignal = 0;
        for (const id of this._settingsSignals)
            this._settings.disconnect(id);
        this._settingsSignals = [];
        this._interfaceSettings.disconnect(this._interfaceSignal);
        this._providerRows.clear();
        this._snapshots.clear();
        this._onGeometryChange = null;
        this.actor.destroy();
        this.actor = null;
    }

    setSnapshot(provider, snapshot) {
        this._snapshots.set(provider, snapshot);
        this._updateProviderCloud(provider);
        this._applyGeometry();
    }

    setSnapshots(snapshots) {
        this._snapshots = new Map(snapshots);
        for (const provider of PROVIDER_IDS)
            this._updateProviderCloud(provider);
        this._applyGeometry();
    }

    setOverviewVisible(visible) {
        this._overviewVisible = visible;
        this._updateVisibility();
    }

    constrainToWorkArea() {
        this._applyGeometry();
    }

    _buildBody() {
        this._body = horizontalBox('agent-pulse-providers', PROVIDER_SPACING);
        this._body.layout_manager.homogeneous = true;
        this._body.y_expand = true;
        this._content.add_child(this._body);
        for (const provider of PROVIDER_IDS)
            this._buildProvider(provider);
        this._updateProviderVisibility();
    }

    _buildProvider(provider) {
        const box = verticalBox('agent-pulse-provider', PROVIDER_GAP);
        box.y_expand = true;
        const top = horizontalBox('agent-pulse-provider-header', 8);
        top.add_child(label(PROVIDER_NAMES[provider], 'agent-pulse-provider-name', true));
        const status = label('未接入', 'agent-pulse-status');
        top.add_child(status);
        box.add_child(top);
        const cloudFrame = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
            y_expand: true,
        });
        const cloud = verticalBox('', CLOUD_GAP);
        cloud.y_align = Clutter.ActorAlign.CENTER;
        cloudFrame.add_child(cloud);
        box.add_child(cloudFrame);
        this._body.add_child(box);
        this._providerRows.set(provider, {box, status, cloud, cloudFrame});
    }

    _buildResizeHandle() {
        const handle = new St.Widget({
            style_class: 'agent-pulse-resize-handle',
            track_hover: true,
            width: 26,
            height: 26,
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.END,
            accessible_name: '拖动右下角调整卡片大小',
        });
        this.actor.add_child(handle);
    }

    _connectSettings() {
        const keys = [
            'card-visible', 'on-top', 'position-x', 'position-y', 'card-width', 'card-height',
            'theme', 'opacity', 'kimi-enabled', 'deepseek-enabled', 'glm-enabled',
            'kimi-dial-size', 'kimi-dial-gap', 'kimi-dial-font',
            'deepseek-value-font', 'deepseek-value-width',
        ];
        for (const key of keys) {
            const id = this._settings.connect(`changed::${key}`, () => {
                if (key === 'theme' || key === 'opacity')
                    this._applyTheme();
                else if (key === 'card-visible')
                    this._updateVisibility();
                else if (key === 'on-top') {
                    this._onTop = this._settings.get_boolean('on-top');
                    this._applyLayer();
                    this._applyTheme();
                } else if (key.endsWith('-enabled')) {
                    this._updateProviderVisibility();
                    this._applyGeometry();
                } else if (key.startsWith('kimi-dial') || key.startsWith('deepseek-value')) {
                    this._updateProviderCloud(key.startsWith('kimi') ? 'kimi' : 'deepseek');
                    this._applyGeometry();
                } else if (!this._applyingGeometry && !this._press)
                    this._applyGeometry();
            });
            this._settingsSignals.push(id);
        }
    }

    _applyLayer() {
        if (!this.actor)
            return;
        const parent = this.actor.get_parent();
        if (parent)
            parent.remove_child(this.actor);
        if (this._onTop) {
            Main.layoutManager.uiGroup.add_child(this.actor);
            this.actor.add_style_class_name('agent-pulse-on-top');
        } else {
            Main.layoutManager._backgroundGroup.add_child(this.actor);
            this.actor.remove_style_class_name('agent-pulse-on-top');
        }
    }

    _applyTheme() {
        if (!this.actor)
            return;
        const theme = this._settings.get_string('theme');
        const systemDark = this._interfaceSettings.get_string('color-scheme') === 'prefer-dark';
        const dark = theme === 'dark' || (theme === 'system' && systemDark);
        this.actor.remove_style_class_name('agent-pulse-dark');
        this.actor.remove_style_class_name('agent-pulse-light');
        this.actor.add_style_class_name(dark ? 'agent-pulse-dark' : 'agent-pulse-light');
        const opacity = this._settings.get_double('opacity');
        const boost = this._onTop ? 0.88 : 0.78;
        const background = dark
            ? `rgba(20, 21, 23, ${opacity * boost})`
            : `rgba(244, 244, 245, ${opacity * boost})`;
        this.actor.set_style(`background-color: ${background};`);
    }

    _enabledCount() {
        return PROVIDER_IDS.filter(provider => this._settings.get_boolean(`${provider}-enabled`)).length;
    }

    _horizontalMetrics(columnWidth = this._settings.get_int('card-width')) {
        const count = Math.max(1, this._enabledCount());
        return {
            count,
            width: count * columnWidth + Math.max(0, count - 1) * PROVIDER_SPACING + HORIZONTAL_PADDING,
        };
    }

    // St packs provider panels at their preferred size, which can exceed the
    // configured card frame (especially after text metrics are applied). The
    // outer frame must never be smaller than the content, or the panels spill
    // outside the rounded background.
    _minimumContentSize(width) {
        if (!this._content)
            return {width: 0, height: 0};
        const [minWidth] = this._content.get_preferred_width(-1);
        const measuredWidth = Math.max(width, minWidth);
        const [minHeight, naturalHeight] = this._content.get_preferred_height(measuredWidth);
        const [, unconstrainedHeight] = this._content.get_preferred_height(-1);
        const height = Math.ceil(Math.max(minHeight, naturalHeight, unconstrainedHeight));
        return {
            width: Math.ceil(minWidth),
            height,
        };
    }


    _applyGeometry() {
        if (!this.actor || this._press)
            return;
        const requested = this._horizontalMetrics();
        const minimum = this._minimumContentSize(requested.width);
        const width = Math.max(requested.width, minimum.width);
        const requestedHeight = this._settings.get_int('card-height');
        // Sub-pixel text metrics can push the preferred height one pixel past
        // the configured 240; keep the requested frame unless it genuinely
        // cannot contain the panels. Never exceed the schema's visible range.
        const minHeight = Math.min(MAX_HEIGHT, minimum.height);
        const height = minHeight <= requestedHeight + 1 ? requestedHeight : minHeight;
        if (height !== requestedHeight)
            this._saveGeometry({height});
        this.actor.set_size(width, height);
        const primary = Main.layoutManager.primaryMonitor;
        const workArea = Main.layoutManager.getWorkAreaForMonitor(primary.index);
        let x = this._settings.get_int('position-x');
        let y = this._settings.get_int('position-y');
        if (x < 0 || y < 0) {
            x = workArea.x + workArea.width - width - 16;
            y = workArea.y + 16;
        }
        const [clampedX, clampedY] = this._clampPosition(x, y, width, height);
        this.actor.set_position(clampedX, clampedY);
        this._emitGeometry();
    }

    _emitGeometry() {
        this._onGeometryChange?.({
            x: this.actor.x,
            y: this.actor.y,
            width: this.actor.width,
            height: this.actor.height,
        });
    }

    _workArea(x, y) {
        const centerX = x + this.actor.width / 2;
        const centerY = y + this.actor.height / 2;
        const monitor = Main.layoutManager.monitors.find(item =>
            centerX >= item.x && centerX < item.x + item.width &&
            centerY >= item.y && centerY < item.y + item.height) ?? Main.layoutManager.primaryMonitor;
        return Main.layoutManager.getWorkAreaForMonitor(monitor.index);
    }

    _clampPosition(x, y, width = this.actor.width, height = this.actor.height) {
        const area = this._workArea(x, y);
        const maxX = Math.max(area.x, area.x + area.width - width);
        const maxY = Math.max(area.y, area.y + area.height - height);
        return [
            Math.round(Math.max(area.x, Math.min(maxX, x))),
            Math.round(Math.max(area.y, Math.min(maxY, y))),
        ];
    }

    _snapPosition(x, y) {
        const area = this._workArea(x, y);
        const lastX = area.x + Math.floor(Math.max(0, area.width - this.actor.width) / POSITION_GRID) * POSITION_GRID;
        const lastY = area.y + Math.floor(Math.max(0, area.height - this.actor.height) / POSITION_GRID) * POSITION_GRID;
        const snappedX = area.x + Math.round((x - area.x) / POSITION_GRID) * POSITION_GRID;
        const snappedY = area.y + Math.round((y - area.y) / POSITION_GRID) * POSITION_GRID;
        return [
            Math.max(area.x, Math.min(lastX, snappedX)),
            Math.max(area.y, Math.min(lastY, snappedY)),
        ];
    }

    // The card lives in the desktop background group, where extensions like
    // Desktop Cube listen for captured pointer events on an ancestor actor to
    // implement desktop-wide drags. Capture runs from the stage downwards, so
    // shielding at the card itself cannot help. Instead we intercept pointer
    // events at the stage level and handle movement, resizing and the
    // click-to-pin toggle ourselves; events over the card never reach the
    // background group at all, while desktop drags anywhere else keep working.
    _handleCapturedEvent(event) {
        if (this._destroyed || !this.actor)
            return Clutter.EVENT_PROPAGATE;
        if (!this.actor.visible || Main.sessionMode.isLocked || Main.modalCount > 0) {
            this._press = null;
            return Clutter.EVENT_PROPAGATE;
        }
        const type = event.type();
        const press = this._press;
        if (type === Clutter.EventType.BUTTON_PRESS) {
            if (press || event.get_button() !== Clutter.BUTTON_PRIMARY)
                return Clutter.EVENT_PROPAGATE;
            if (!this._beginPress(event.get_coords()))
                return Clutter.EVENT_PROPAGATE;
            return Clutter.EVENT_STOP;
        }
        if (type === Clutter.EventType.TOUCH_BEGIN) {
            if (press || !this._beginPress(event.get_coords()))
                return Clutter.EVENT_PROPAGATE;
            this._press.sequence = event.get_event_sequence();
            return Clutter.EVENT_STOP;
        }
        if (!press)
            return type === Clutter.EventType.SCROLL && this._pointInCard(event.get_coords())
                ? Clutter.EVENT_STOP
                : Clutter.EVENT_PROPAGATE;
        if (type === Clutter.EventType.BUTTON_RELEASE) {
            if (event.get_button() !== Clutter.BUTTON_PRIMARY)
                return Clutter.EVENT_PROPAGATE;
            this._finishPress(event);
            return Clutter.EVENT_STOP;
        }
        if (type === Clutter.EventType.TOUCH_END || type === Clutter.EventType.TOUCH_CANCEL) {
            if (press.sequence !== null && event.get_event_sequence() !== press.sequence)
                return Clutter.EVENT_PROPAGATE;
            this._finishPress(type === Clutter.EventType.TOUCH_END ? event : null);
            return Clutter.EVENT_STOP;
        }
        if (type === Clutter.EventType.MOTION || type === Clutter.EventType.TOUCH_UPDATE) {
            if (press.sequence !== null && type === Clutter.EventType.TOUCH_UPDATE &&
                event.get_event_sequence() !== press.sequence)
                return Clutter.EVENT_PROPAGATE;
            this._updatePress(event);
            return Clutter.EVENT_STOP;
        }
        if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN ||
            type === Clutter.EventType.SCROLL)
            return Clutter.EVENT_STOP;
        return Clutter.EVENT_PROPAGATE;
    }

    _beginPress([x, y]) {
        if (!this._pointInCard([x, y]))
            return false;
        const [cardX, cardY] = this.actor.get_transformed_position();
        const [width, height] = this.actor.get_transformed_size();
        const inResizeCorner = x - cardX >= width - 26 && y - cardY >= height - 26;
        this._press = {
            sequence: null,
            startX: x,
            startY: y,
            baseX: cardX,
            baseY: cardY,
            baseWidth: this.actor.width,
            baseHeight: this.actor.height,
            mode: inResizeCorner ? 'resize' : 'press',
            moved: false,
        };
        return true;
    }

    _updatePress(event) {
        const press = this._press;
        const [x, y] = event.get_coords();
        const deltaX = x - press.startX;
        const deltaY = y - press.startY;
        if (!press.moved) {
            const threshold = St.Settings.get().drag_threshold;
            if (Math.abs(deltaX) <= threshold && Math.abs(deltaY) <= threshold)
                return;
            press.moved = true;
        }
        if (press.mode === 'resize') {
            const minimum = this._horizontalMetrics(MIN_COLUMN_WIDTH);
            const maximum = this._horizontalMetrics(MAX_COLUMN_WIDTH);
            const minWidth = Math.max(minimum.width, this._minimumContentSize(minimum.width).width);
            const width = Math.round(Math.max(minWidth,
                Math.min(maximum.width, press.baseWidth + deltaX)));
            const minHeight = Math.max(MIN_HEIGHT, this._minimumContentSize(width).height - 1);
            const height = Math.round(Math.max(minHeight,
                Math.min(MAX_HEIGHT, press.baseHeight + deltaY)));
            this.actor.set_size(width, height);
            const [clampedX, clampedY] = this._clampPosition(this.actor.x, this.actor.y, width, height);
            this.actor.set_position(clampedX, clampedY);
            this._emitGeometry();
        } else if (event.get_state() & Clutter.ModifierType.MOD1_MASK) {
            const [nextX, nextY] = this._snapPosition(press.baseX + deltaX, press.baseY + deltaY);
            this.actor.set_position(nextX, nextY);
            this._emitGeometry();
        }
    }

    _finishPress(event) {
        const press = this._press;
        this._press = null;
        if (!press.moved) {
            const alt = event && (event.get_state() & Clutter.ModifierType.MOD1_MASK);
            if (press.mode === 'press' && !alt)
                this._settings.set_boolean('on-top', !this._settings.get_boolean('on-top'));
            return;
        }
        if (press.mode === 'resize') {
            const {count} = this._horizontalMetrics();
            const width = (this.actor.width - HORIZONTAL_PADDING -
                Math.max(0, count - 1) * PROVIDER_SPACING) / count;
            this._saveGeometry({
                x: this.actor.x, y: this.actor.y,
                width, height: this.actor.height,
            });
        } else {
            this._saveGeometry({x: this.actor.x, y: this.actor.y});
        }
    }

    _pointInCard([x, y]) {
        const [cardX, cardY] = this.actor.get_transformed_position();
        const [width, height] = this.actor.get_transformed_size();
        return x >= cardX && x <= cardX + width && y >= cardY && y <= cardY + height;
    }

    _saveGeometry({x, y, width, height}) {
        this._applyingGeometry = true;
        if (x !== undefined)
            this._settings.set_int('position-x', Math.round(x));
        if (y !== undefined)
            this._settings.set_int('position-y', Math.round(y));
        if (width !== undefined)
            this._settings.set_int('card-width', Math.round(width));
        if (height !== undefined)
            this._settings.set_int('card-height', Math.round(height));
        this._applyingGeometry = false;
    }

    _updateVisibility() {
        if (this.actor)
            this.actor.visible = this._settings.get_boolean('card-visible') && !this._overviewVisible;
    }

    _updateProviderVisibility() {
        for (const provider of PROVIDER_IDS) {
            const row = this._providerRows.get(provider);
            if (row)
                row.box.visible = this._settings.get_boolean(`${provider}-enabled`);
        }
    }

    _addDialRow(container, windows, size = DIAL_SIZE, gap = 8, fonts = null, monthly = null) {
        const dialRow = horizontalBox('agent-pulse-dial-row', gap);
        dialRow.layout_manager.homogeneous = false;
        dialRow.x_expand = false;
        dialRow.x_align = Clutter.ActorAlign.CENTER;
        windows.forEach((window, index) =>
            dialRow.add_child(createDialColumn(
                window, index, size, fonts, monthly && index === 0 ? monthly : null)));
        container.add_child(dialRow);
    }

    // Extra quota windows are collapsed into one quiet footer line so the
    // 240 px card never grows just because an endpoint reports more windows.
    _addExtraWindowsLine(container, windows) {
        if (windows.length === 0)
            return;
        const line = horizontalBox('agent-pulse-extra-windows', 8);
        line.x_expand = false;
        line.x_align = Clutter.ActorAlign.CENTER;
        for (const window of windows) {
            const ratio = quotaRatio(window);
            const percent = ratio === null ? '—' : `${Math.round(ratio * 100)}%`;
            const reset = formatShortReset(window.resetAt);
            line.add_child(label(
                `${window.label} ${percent}${reset ? ` · ${reset}` : ''}`,
                'agent-pulse-extra-window'));
        }
        container.add_child(line);
    }

    _addPrimaryQuota(row, window) {
        const ratio = quotaRatio(window);
        const hero = horizontalBox('agent-pulse-primary-metric', 10);
        hero.add_child(createLegacyGauge(window));
        const details = verticalBox('agent-pulse-primary-copy', 5);
        details.y_align = Clutter.ActorAlign.CENTER;
        details.add_child(label(window.label, 'agent-pulse-metric-heading', true));
        const amount = label(quotaDetail(window, ratio), 'agent-pulse-primary-detail', true);
        amount.clutter_text.line_wrap = true;
        details.add_child(amount);
        const reset = formatReset(window.resetAt);
        if (reset)
            details.add_child(label(reset, 'agent-pulse-muted', true));
        hero.add_child(details);
        row.cloud.add_child(hero);
    }

    _addSecondaryQuota(container, window) {
        const ratio = quotaRatio(window);
        const box = verticalBox('agent-pulse-quota-row', 4);
        const top = horizontalBox('', 8);
        top.add_child(label(window.label, 'agent-pulse-detail-strong', true));
        top.add_child(label(ratio === null ? '—' : `${Math.round(ratio * 100)}%`,
            'agent-pulse-quota-percent'));
        box.add_child(top);
        if (ratio !== null) {
            const track = new St.Widget({
                style_class: 'agent-pulse-progress-track',
                x_expand: true,
                layout_manager: new Clutter.BinLayout(),
                clip_to_allocation: true,
            });
            const fill = new St.Widget({
                style_class: 'agent-pulse-progress-fill',
                x_align: Clutter.ActorAlign.START,
            });
            const updateFill = () => {
                fill.width = Math.round(track.width * ratio);
            };
            track.connect('notify::width', updateFill);
            track.add_child(fill);
            box.add_child(track);
        }
        const details = [quotaDetail(window, ratio), formatReset(window.resetAt)]
            .filter(Boolean).join(' · ');
        const detailLabel = label(details, 'agent-pulse-muted', true);
        detailLabel.clutter_text.line_wrap = true;
        box.add_child(detailLabel);
        container.add_child(box);
    }

    _addBalance(row, balance) {
        row.cloud.y_align = Clutter.ActorAlign.FILL;
        const head = horizontalBox('agent-pulse-retro-head', 8);
        head.add_child(createWhaleBadge());
        head.add_child(label(balance.currency, 'agent-pulse-currency'));
        row.cloud.add_child(head);
        const box = verticalBox('agent-pulse-retro-card', 5);
        box.y_expand = true;
        const items = [
            ['充值余额', balance.toppedUp, SEGMENT_COLORS.green, false],
            ['赠送余额', balance.granted, SEGMENT_COLORS.green, false],
            ['今日使用', balance.spentToday ?? null, SEGMENT_COLORS.amber, true],
        ];
        for (const [title, value, color, spent] of items) {
            const line = horizontalBox('agent-pulse-retro-row', 6);
            line.y_expand = true;
            const indicator = new St.Widget({
                style_class: 'agent-pulse-led-dot',
                width: 7,
                height: 7,
                y_align: Clutter.ActorAlign.CENTER,
            });
            indicator.set_style(`background-color: rgb(${color[0]}, ${color[1]}, ${color[2]});`);
            line.add_child(indicator);
            line.add_child(label(title, 'agent-pulse-retro-label'));
            line.add_child(new St.Widget({x_expand: true}));
            line.add_child(createLedValue(
                value === null || value === undefined ? '—' : formatAmount(value), color, spent,
                this._settings.get_int('deepseek-value-width'), false,
                this._settings.get_int('deepseek-value-font')));
            box.add_child(line);
        }
        row.cloud.add_child(box);
    }

    // DeepSeek can return several currencies. Stacking one three-row panel per
    // currency would force the card past 240 px, so multiple currencies share
    // one whale header and one three-row ledger, with one value column each.
    _addCompactBalances(row, balances) {
        row.cloud.y_align = Clutter.ActorAlign.FILL;
        const cardWidth = this._settings.get_int('card-width');
        const innerWidth = Math.max(120, cardWidth - 36);
        const valueWidth = Math.max(40, Math.min(COMPACT_VALUE_WIDTH,
            Math.floor((innerWidth - 62 - (balances.length - 1) * 4) / balances.length)));
        const head = horizontalBox('agent-pulse-retro-head', 4);
        head.add_child(createWhaleBadge());
        head.add_child(new St.Widget({x_expand: true}));
        for (const balance of balances) {
            head.add_child(createCurrencyCell(balance.currency, valueWidth));
        }
        head.add_child(new St.Widget({width: 7}));
        row.cloud.add_child(head);

        const box = verticalBox('agent-pulse-retro-card agent-pulse-retro-card-compact', 4);
        box.y_expand = true;
        const items = [
            ['充值余额', balance => balance.toppedUp, SEGMENT_COLORS.green, false],
            ['赠送余额', balance => balance.granted, SEGMENT_COLORS.green, false],
            ['今日使用', balance => balance.spentToday ?? null, SEGMENT_COLORS.amber, true],
        ];
        for (const [title, read, color, spent] of items) {
            const line = horizontalBox('agent-pulse-retro-row', 4);
            line.y_expand = true;
            const indicator = new St.Widget({
                style_class: 'agent-pulse-led-dot',
                width: 6,
                height: 6,
                y_align: Clutter.ActorAlign.CENTER,
            });
            indicator.set_style(`background-color: rgb(${color[0]}, ${color[1]}, ${color[2]});`);
            line.add_child(indicator);
            line.add_child(label(title, 'agent-pulse-retro-label agent-pulse-retro-label-compact'));
            line.add_child(new St.Widget({x_expand: true}));
            for (const balance of balances) {
                const value = read(balance);
                line.add_child(createLedValue(
                    value === null || value === undefined ? '—' : formatAmount(value),
                    color, spent, valueWidth, true,
                    Math.min(15, this._settings.get_int('deepseek-value-font'))));
            }
            box.add_child(line);
        }
        row.cloud.add_child(box);
    }

    _updateProviderCloud(provider) {
        const row = this._providerRows.get(provider);
        if (!row)
            return;
        row.cloud.destroy_all_children();
        row.cloud.y_align = Clutter.ActorAlign.CENTER;
        const snapshot = this._snapshots.get(provider) ?? {
            status: 'unconfigured', message: '未接入', data: null,
        };
        const statusNames = {
            stale: '数据过期', unconfigured: '未接入',
            unavailable: '暂不可用', unsupported: '暂不支持',
        };
        if ((snapshot.status === 'ok' || snapshot.status === 'cached') && snapshot.fetchedAt)
            row.status.text = formatTime(snapshot.fetchedAt);
        else
            row.status.text = statusNames[snapshot.status] ?? '暂不可用';
        if (snapshot.status === 'ok' || snapshot.status === 'cached')
            row.status.remove_style_class_name('agent-pulse-warning');
        else
            row.status.add_style_class_name('agent-pulse-warning');

        if (snapshot.status !== 'ok' && snapshot.message && !snapshot.data) {
            const message = label(snapshot.message, 'agent-pulse-detail', true);
            message.clutter_text.line_wrap = true;
            row.cloud.add_child(message);
        }
        if (snapshot.data?.kind === 'balance') {
            const balances = snapshot.data.balances;
            if (balances.length === 1)
                this._addBalance(row, balances[0]);
            else if (balances.length > 1)
                this._addCompactBalances(row, balances);
        } else if (snapshot.data?.kind === 'quota') {
            const windows = snapshot.data.windows
                .filter(window => provider === 'glm' || !['usage', 'limit_7d'].includes(window.id))
                .slice(0, 4);
            if (provider === 'glm') {
                const primaryIndex = Math.max(0, windows.findIndex(window => window.id === 'limit_5h'));
                this._addPrimaryQuota(row, windows[primaryIndex]);
                const secondary = windows.filter((_window, index) => index !== primaryIndex);
                if (secondary.length > 0)
                    this._addSecondaryQuota(row.cloud, secondary[0]);
                this._addExtraWindowsLine(row.cloud, secondary.slice(1));
            } else {
                const monthly = kimiMonthlyComposition(windows);
                const monthlyWindow = monthly
                    ? windows.find(window => window.id === 'limit_month_total') : null;
                const fiveHourWindow = windows.find(window => window.id === 'limit_5h');
                const dialWindows = monthlyWindow
                    ? [monthlyWindow, ...(fiveHourWindow ? [fiveHourWindow] : [])]
                    : windows.filter(window => windowDuration(window) !== null).slice(0, 1);
                const extraWindows = windows.filter(window => !dialWindows.includes(window) &&
                    (!monthly || window.id !== 'limit_month_code'));
                // Overlay the mascot at the top-left, aligned with DeepSeek's
                // whale. BinLayout centres children, so use FixedLayout to put
                // the blob at the top and centre the dial block in the whole
                // panel content area.
                const frame = row.cloudFrame;
                frame.layout_manager = new OverlayLayout();
                frame.overlayContent = row.cloud;
                const blob = createKimiBlob();
                frame.overlayMascot = blob;
                frame.add_child(blob);
                const content = verticalBox('', 4);
                content.y_align = Clutter.ActorAlign.CENTER;
                row.cloud.add_child(content);
                const dialSize = this._settings.get_int('kimi-dial-size');
                const scale = this._settings.get_int('kimi-dial-font') / 100;
                const fonts = {
                    number: Math.max(10, Math.round(24 * scale)),
                    time: Math.max(9, Math.round(16 * scale)),
                    reset: Math.max(8, Math.round(9 * scale)),
                    caption: Math.max(9, Math.round(11 * scale)),
                };
                const gap = this._settings.get_int('kimi-dial-gap');
                this._addDialRow(content, dialWindows, dialSize, gap, fonts, monthly);
                this._addExtraWindowsLine(content, extraWindows);
            }
        }
    }
}
