(() => {
  'use strict';

  /* ==========================================================================
     Data and constants
     ========================================================================== */

  const MONTHS = ['Июнь', 'Июль', 'Август'];
  const WARM_PER_DAY = [92, 127, 176];
  const HOT_PER_DAY = [9, 14, 18];

  const HOURS_NEEDED = 48; // hours of work the lead flow requires per day
  const HOURS_PER_MANAGER = 7; // normal workload per manager per shift
  const MIN_MANAGERS = Math.ceil(HOURS_NEEDED / HOURS_PER_MANAGER);
  const GAUGE_MAX_HOURS = 14;
  const BALANCE_MIN_LOAD = 6; // below this workload the shift has spare capacity

  const PEAK_START = 18.5; // 18:30
  const PEAK_END = 22.5; // 22:30

  const FUNNELS = {
    warm: {
      values: [100, 64, 18, 7],
      title: 'Тёплые платят<br><span class="blue">7 из 100</span>',
      note: '<b>Тёплые контакты</b> быстро остывают: до полной оплаты за 14 дней доходят 7 из 100, в 6 раз реже горячих. Им нужен быстрый первый контакт и прогрев.',
      conversion: '7%',
      color: 'var(--blue-2)',
    },
    hot: {
      values: [100, 82, 61, 43],
      title: 'Горячие платят<br><span class="coral">43 из 100</span>',
      note: '<b>Горячие заявки</b> доходят до полной оплаты в 43 случаях из 100, в 6 раз чаще тёплых. Каждая горячая заявка без быстрого ответа — прямая потеря выручки.',
      conversion: '43%',
      color: 'var(--coral)',
    },
  };

  const STAFF_OPTIONS = [
    { count: 9, title: 'Минимум при 6 сменах в неделю', formula: '7 в смене × 7 дней ÷ 6 смен = 8,2 → 9' },
    { count: 10, title: 'Базовый штат при графике 5/2', formula: '7 в смене × 7 дней ÷ 5 смен = 9,8 → 10' },
    {
      count: 12,
      title: 'Рекомендуемый штат с резервом ~20%',
      formula: '10 базово + 2 на отпуска, больничные и рост потока',
      reserve: 2,
      recommended: true,
    },
  ];

  /* ==========================================================================
     Helpers
     ========================================================================== */

  const byId = (id) => document.getElementById(id);
  const queryAll = (selector, root = document) => [...root.querySelectorAll(selector)];
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const formatDecimal = (value) => value.toFixed(1).replace('.', ',');
  const easeOutCubic = (progress) => 1 - (1 - progress) ** 3;

  const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Latest animation per element, so a new one cancels the one before it. */
  const activeAnimations = new WeakMap();

  /** Animates an element's text from one number to another. */
  function animateNumber(element, { from = 0, to, format = Math.round, duration = 700 }) {
    if (prefersReducedMotion) {
      element.textContent = format(to);
      return;
    }

    const token = {};
    const isCurrent = () => activeAnimations.get(element) === token;
    const startTime = performance.now();
    activeAnimations.set(element, token);

    const step = (now) => {
      if (!isCurrent()) return;
      const progress = clamp((now - startTime) / duration, 0, 1);
      element.textContent = format(from + (to - from) * easeOutCubic(progress));
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);

    // Guarantees the final value when animation frames are paused (background tab).
    setTimeout(() => {
      if (isCurrent()) element.textContent = format(to);
    }, duration + 120);
  }

  function countUp(element) {
    const { count, suffix = '' } = element.dataset;
    animateNumber(element, {
      to: Number(count),
      format: (value) => Math.round(value) + suffix,
      duration: 1400,
    });
  }

  /** Enlarges SVG labels when the drawing is scaled down, so they stay readable. */
  function fitSvgText(svg) {
    const renderedWidth = svg.getBoundingClientRect().width;
    if (!renderedWidth) return;

    const scale = clamp(svg.viewBox.baseVal.width / renderedWidth, 1, 1.7);
    svg.querySelectorAll('text').forEach((label) => {
      label.dataset.fs ??= parseFloat(label.getAttribute('font-size')) || 12;
      label.setAttribute('font-size', (label.dataset.fs * scale).toFixed(1));
    });
  }

  function fitAllSvgText() {
    queryAll('#chart svg, #clockSvg, #meterCard svg').forEach(fitSvgText);
  }

  const personIcon = ({ className = '', style = '' } = {}) =>
    `<svg${style && ` style="${style}"`} viewBox="0 0 24 24" fill="currentColor" class="${className}"><circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z"/></svg>`;

  /* ==========================================================================
     Reveal on scroll
     ========================================================================== */

  /** Wraps every word in spans so headings can slide in word by word. */
  function splitIntoWords(heading) {
    const wrapWords = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE) {
          wrapWords(child);
          return;
        }
        if (child.nodeType !== Node.TEXT_NODE) return;

        const fragment = document.createDocumentFragment();
        child.textContent
          .split(/(\s+)/)
          .filter(Boolean)
          .forEach((part) => {
            if (!part.trim()) {
              fragment.append(' ');
              return;
            }
            const mask = document.createElement('span');
            const word = document.createElement('span');
            mask.className = 'w';
            word.textContent = part;
            mask.append(word);
            fragment.append(mask);
          });
        child.replaceWith(fragment);
      });
    };

    wrapWords(heading);
    queryAll('.w > span', heading).forEach((word, index) => {
      word.style.transitionDelay = `${index * 0.06}s`;
    });
  }

  function initReveal() {
    queryAll('.split').forEach(splitIntoWords);

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(({ isIntersecting, target }) => {
          if (!isIntersecting) return;
          target.classList.add('in');
          queryAll('[data-count]', target).forEach(countUp);
          observer.unobserve(target);
        });
      },
      { threshold: 0.2 },
    );
    queryAll('.reveal, .split, .chart, .clock').forEach((element) => observer.observe(element));
  }

  /* ==========================================================================
     Segmented controls
     ========================================================================== */

  function movePill(segment) {
    const activeButton = segment.querySelector('[aria-pressed="true"]');
    const pill = segment.querySelector('.pill');
    if (!activeButton) return;
    pill.style.width = `${activeButton.offsetWidth}px`;
    pill.style.transform = `translateX(${activeButton.offsetLeft - 5}px)`;
  }

  function moveAllPills() {
    queryAll('.segmented').forEach(movePill);
  }

  /* ==========================================================================
     Lead flow: month switch and chart
     ========================================================================== */

  const CHART_PADDING = { left: 40, right: 40, top: 30, bottom: 40 };
  const chart = byId('chart');
  let selectedMonth = MONTHS.length - 1;
  let chartScale = null;

  /** Builds a smooth SVG path through the given points. */
  function smoothPath(points) {
    const [[startX, startY]] = points;
    return points.slice(1).reduce((path, [x, y], index) => {
      const [previousX, previousY] = points[index];
      const middleX = (previousX + x) / 2;
      return `${path} C${middleX},${previousY} ${middleX},${y} ${x},${y}`;
    }, `M${startX},${startY}`);
  }

  function drawChart() {
    const width = chart.clientWidth;
    const height = chart.clientHeight;
    if (!width) return;

    const { left, right, top, bottom } = CHART_PADDING;
    const innerWidth = width - left - right;
    const innerHeight = height - top - bottom;
    const baseline = top + innerHeight;

    const x = (index) => left + (innerWidth * index) / 2;
    const yWarm = (value) => top + innerHeight * (1 - value / 200);
    const yHot = (value) => top + innerHeight * (1 - value / 40);
    chartScale = { x, yWarm, yHot, width };

    const warmPath = smoothPath(WARM_PER_DAY.map((value, i) => [x(i), yWarm(value)]));
    const hotPath = smoothPath(HOT_PER_DAY.map((value, i) => [x(i), yHot(value)]));
    const closeArea = (path) => `${path} L${x(2)},${baseline} L${x(0)},${baseline} Z`;

    const gridLines = [0, 50, 100, 150, 200]
      .map((value) => {
        const y = yWarm(value);
        return `
          <line x1="${left}" x2="${width - right}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,${value ? '.06' : '.14'})"/>
          <text x="${left - 12}" y="${y + 4}" text-anchor="end" font-size="11" fill="#7FA2FF">${value}</text>
          <text x="${width - right + 12}" y="${y + 4}" font-size="11" fill="#FF9478">${value / 5}</text>`;
      })
      .join('');

    const labelAnchors = ['start', 'middle', 'end'];
    const months = MONTHS.map(
      (month, i) => `
        <circle class="point" data-i="${i}" data-s="w" cx="${x(i)}" cy="${yWarm(WARM_PER_DAY[i])}" r="6" fill="#08080A" stroke="#7FA2FF" stroke-width="3"/>
        <circle class="point" data-i="${i}" data-s="h" cx="${x(i)}" cy="${yHot(HOT_PER_DAY[i])}" r="6" fill="#08080A" stroke="#FF5F3A" stroke-width="3"/>
        <text class="month-label" data-i="${i}" x="${x(i)}" y="${height - 12}" text-anchor="${labelAnchors[i]}" font-size="13" font-weight="600" fill="#7D7F88">${month}</text>
        <rect class="hit" data-i="${i}" x="${x(i) - innerWidth / 6}" y="${top}" width="${innerWidth / 3}" height="${innerHeight + bottom}" fill="transparent"><title>${month}</title></rect>`,
    ).join('');

    chart.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}">
        <defs>
          <linearGradient id="warmArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3D74FF" stop-opacity=".45"/><stop offset="1" stop-color="#3D74FF" stop-opacity="0"/></linearGradient>
          <linearGradient id="hotArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF5F3A" stop-opacity=".35"/><stop offset="1" stop-color="#FF5F3A" stop-opacity="0"/></linearGradient>
          <filter id="lineGlow"><feGaussianBlur stdDeviation="6"/></filter>
        </defs>
        ${gridLines}
        <rect id="band" x="${x(selectedMonth) - 40}" y="${top}" width="80" height="${innerHeight}" rx="20" fill="rgba(255,255,255,.05)"/>
        <path class="area" d="${closeArea(warmPath)}" fill="url(#warmArea)"/>
        <path class="area" d="${closeArea(hotPath)}" fill="url(#hotArea)"/>
        <path d="${warmPath}" fill="none" stroke="#3D74FF" stroke-width="8" opacity=".5" filter="url(#lineGlow)"/>
        <path class="draw" d="${warmPath}" fill="none" stroke="#7FA2FF" stroke-width="3.5" stroke-linecap="round"/>
        <path class="draw" d="${hotPath}" fill="none" stroke="#FF5F3A" stroke-width="3.5" stroke-linecap="round"/>
        ${months}
        <g id="tip">
          <rect id="tipBackground" x="-90" y="-50" width="180" height="40" rx="20" fill="#F4F4F1"/>
          <text id="tipText" x="0" y="-30" dominant-baseline="central" text-anchor="middle" font-size="13" font-weight="700" fill="#0B0B0C"></text>
        </g>
      </svg>`;

    queryAll('.draw', chart).forEach((path) => {
      path.style.setProperty('--len', Math.ceil(path.getTotalLength()));
    });
    updateChart();
  }

  function updateChart() {
    if (!chartScale) return;
    const { x, yWarm, yHot } = chartScale;
    const isSelected = (element) => Number(element.dataset.i) === selectedMonth;

    byId('band').setAttribute('x', x(selectedMonth) - 40);

    queryAll('.point', chart).forEach((point) => {
      const selected = isSelected(point);
      const seriesColor = point.dataset.s === 'w' ? '#7FA2FF' : '#FF5F3A';
      point.setAttribute('r', selected ? 9 : 5);
      point.setAttribute('fill', selected ? seriesColor : '#08080A');
    });

    queryAll('.month-label', chart).forEach((label) => {
      const selected = isSelected(label);
      label.setAttribute('fill', selected ? '#F4F4F1' : '#7D7F88');
      label.setAttribute('font-weight', selected ? 800 : 600);
    });

    const warm = WARM_PER_DAY[selectedMonth];
    const hot = HOT_PER_DAY[selectedMonth];
    byId('tipText').textContent = `${warm} тёплых · ${hot} горячих`;
    fitSvgText(chart.querySelector('svg'));
    placeTooltip(x(selectedMonth), Math.min(yWarm(warm), yHot(hot)));
  }

  /** Sizes the tooltip to its text and keeps it clear of the axis labels. */
  function placeTooltip(targetX, targetY) {
    const tooltip = byId('tip');
    const text = byId('tipText');
    const background = byId('tipBackground');

    const textWidth = text.getComputedTextLength() || text.textContent.length * 7.4;
    const tooltipWidth = Math.ceil(textWidth) + 44;
    background.setAttribute('width', tooltipWidth);
    background.setAttribute('x', -tooltipWidth / 2);

    const halfWidth = tooltipWidth / 2;
    const minX = CHART_PADDING.left - 6 + halfWidth;
    const maxX = chartScale.width - CHART_PADDING.right + 6 - halfWidth;
    const tooltipX = clamp(targetX, minX, maxX);
    const isFirstPlacement = !tooltip.dataset.on;

    // The first placement must not animate from the corner of the chart.
    if (isFirstPlacement) tooltip.style.transition = 'none';
    tooltip.setAttribute('transform', `translate(${tooltipX},${targetY})`);
    if (isFirstPlacement) {
      tooltip.getBoundingClientRect(); // force a reflow before restoring the transition
      tooltip.style.transition = '';
      tooltip.dataset.on = 1;
    }
  }

  function getGrowthLabel(month) {
    const growthSince = (base) => Math.round((WARM_PER_DAY[month] / WARM_PER_DAY[base] - 1) * 100);
    if (month === 0) return 'стартовый месяц наблюдения';
    if (month === 1) return `↑ +${growthSince(0)}% к июню`;
    return `↑ +${growthSince(0)}% к июню · +${growthSince(1)}% к июлю`;
  }

  function setMonth(month) {
    const previous = selectedMonth;
    selectedMonth = month;

    queryAll('#periodSeg button').forEach((button) => {
      button.setAttribute('aria-pressed', Number(button.dataset.p) === month);
    });
    movePill(byId('periodSeg'));

    animateNumber(byId('warmValue'), { from: WARM_PER_DAY[previous], to: WARM_PER_DAY[month] });
    animateNumber(byId('hotValue'), { from: HOT_PER_DAY[previous], to: HOT_PER_DAY[month] });
    animateNumber(byId('ratioValue'), {
      from: WARM_PER_DAY[previous] / HOT_PER_DAY[previous],
      to: WARM_PER_DAY[month] / HOT_PER_DAY[month],
      format: formatDecimal,
    });
    byId('growthBadge').textContent = getGrowthLabel(month);
    updateChart();
  }

  function initFlow() {
    queryAll('#periodSeg button').forEach((button) => {
      button.addEventListener('click', () => setMonth(Number(button.dataset.p)));
    });
    chart.addEventListener('click', ({ target }) => {
      const hitArea = target.closest('.hit');
      if (hitArea) setMonth(Number(hitArea.dataset.i));
    });
    setMonth(selectedMonth);
  }

  /* ==========================================================================
     24-hour clock
     ========================================================================== */

  function drawClock() {
    const center = 200;
    const radius = 170;
    const circumference = 2 * Math.PI * radius;
    const peakMiddle = (PEAK_START + PEAK_END) / 2;

    const pointAt = (distance, hour) => {
      const angle = (hour / 24) * 2 * Math.PI - Math.PI / 2;
      return [center + distance * Math.cos(angle), center + distance * Math.sin(angle)];
    };

    const wedgeRadius = radius - 13;
    const [wedgeStartX, wedgeStartY] = pointAt(wedgeRadius, PEAK_START);
    const [wedgeEndX, wedgeEndY] = pointAt(wedgeRadius, PEAK_END);
    const arcLength = ((PEAK_END - PEAK_START) / 24) * circumference;
    const arcRotation = (PEAK_START / 24) * 360 - 90;

    const drawHour = (hour) => {
      const isMajor = hour % 6 === 0;
      const isPeak = hour > PEAK_START && hour < PEAK_END;
      const [x1, y1] = pointAt(radius - 34, hour);
      const [x2, y2] = pointAt(radius - 34 - (isMajor ? 14 : 6), hour);
      const tick = `<line class="hour-tick${isPeak ? ' on' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(255,255,255,${isMajor ? 0.5 : 0.18})" stroke-width="${isMajor ? 2 : 1.5}" stroke-linecap="round"/>`;
      if (!isMajor) return tick;

      const isSide = hour === 6 || hour === 18;
      const anchor = { 6: 'start', 18: 'end' }[hour] ?? 'middle';
      const [labelX, labelY] = pointAt(isSide ? radius + 24 : radius - 66, hour);
      return `${tick}<text x="${labelX}" y="${labelY}" dominant-baseline="central" text-anchor="${anchor}" font-size="12" fill="#7D7F88">${String(hour).padStart(2, '0')}:00</text>`;
    };
    const hours = Array.from({ length: 24 }, (_, hour) => drawHour(hour)).join('');

    const [handStartX, handStartY] = pointAt(radius - 42, peakMiddle);
    const [handEndX, handEndY] = pointAt(radius - 62, peakMiddle);

    byId('clockSvg').innerHTML = `
      <defs>
        <linearGradient id="arcGradient" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#3D74FF"/><stop offset="1" stop-color="#9DB8FF"/></linearGradient>
        <radialGradient id="wedgeGradient" cx="200" cy="200" r="160" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3D74FF" stop-opacity="0"/><stop offset="1" stop-color="#3D74FF" stop-opacity=".28"/></radialGradient>
      </defs>
      <circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="26"/>
      <path class="wedge" d="M${center} ${center} L${wedgeStartX} ${wedgeStartY} A${wedgeRadius} ${wedgeRadius} 0 0 1 ${wedgeEndX} ${wedgeEndY} Z" fill="url(#wedgeGradient)"/>
      <circle class="evening-arc" cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="url(#arcGradient)" stroke-width="26" stroke-linecap="round" transform="rotate(${arcRotation} ${center} ${center})" style="--arc:${arcLength}"/>
      ${hours}
      <g class="hand">
        <line x1="${handStartX}" y1="${handStartY}" x2="${handEndX}" y2="${handEndY}" stroke="#7FA2FF" stroke-width="3" stroke-linecap="round"/>
        <circle cx="${handEndX}" cy="${handEndY}" r="4" fill="#7FA2FF"/>
      </g>`;

    const [chipX, chipY] = pointAt(radius + 30, peakMiddle);
    const chip = byId('clockChip');
    chip.style.left = `${(chipX / 400) * 100}%`;
    chip.style.top = `${(chipY / 400) * 100}%`;
  }

  function initClock() {
    const clock = byId('clock');
    const hint = byId('clockHint');

    const toggleView = () => {
      const showsDayShare = clock.classList.toggle('alt');
      clock.setAttribute('aria-pressed', showsDayShare);
      clock.querySelector('.clock-contacts').setAttribute('aria-hidden', showsDayShare);
      clock.querySelector('.clock-day').setAttribute('aria-hidden', !showsDayShare);
      hint.classList.toggle('on', showsDayShare);
      byId('clockHintText').textContent = showsDayShare ? 'Вернуться к контактам' : 'Сколько это от суток?';
    };

    drawClock();
    clock.addEventListener('click', toggleView);
    hint.addEventListener('click', toggleView);
    clock.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      toggleView();
    });
  }

  /* ==========================================================================
     Funnel
     ========================================================================== */

  // px reserved above the columns for their labels (phones hide the step conversion)
  const FUNNEL_LABEL_SPACE = { phone: 48, desktop: 130 };
  const phoneLayout = matchMedia('(max-width: 640px)');
  const funnel = byId('funnelChart');
  let funnelType = 'hot';
  let isFunnelVisible = false;

  function renderFunnel() {
    const { values, title, note, conversion, color } = FUNNELS[funnelType];

    const labelSpace = phoneLayout.matches ? FUNNEL_LABEL_SPACE.phone : FUNNEL_LABEL_SPACE.desktop;

    funnel.className = `funnel ${funnelType}`;
    if (!funnel.children.length) {
      funnel.innerHTML = values
        .map(
          () =>
            '<div class="funnel-stage"><span class="conv"></span><div class="v num">0</div><div class="col"></div></div>',
        )
        .join('');
    }

    [...funnel.children].forEach((stage, i) => {
      const value = values[i];
      if (isFunnelVisible) {
        const valueElement = stage.querySelector('.v');
        const columnHeight = Math.max(((funnel.clientHeight - labelSpace) * value) / 100, 6);
        stage.querySelector('.col').style.height = `${columnHeight}px`;
        animateNumber(valueElement, { from: Number(valueElement.textContent), to: value });
      }
      stage.querySelector('.conv').textContent = i
        ? `→ ${Math.round((value / values[i - 1]) * 100)}% от шага`
        : 'база';
    });

    byId('funnelTitle').innerHTML = title;
    byId('funnelNote').innerHTML = note;
    byId('funnelResult').textContent = conversion;
    byId('funnelResult').style.color = color;

    const segment = byId('funnelSeg');
    queryAll('button', segment).forEach((button) => {
      button.setAttribute('aria-pressed', button.dataset.f === funnelType);
    });
    movePill(segment);
    segment.querySelector('.pill').style.background = color;
  }

  function initFunnel() {
    queryAll('#funnelSeg button').forEach((button) => {
      button.addEventListener('click', () => {
        funnelType = button.dataset.f;
        renderFunnel();
      });
    });

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        isFunnelVisible = true;
        renderFunnel();
        observer.disconnect();
      },
      { threshold: 0.3 },
    );
    observer.observe(funnel);
    renderFunnel();
  }

  /* ==========================================================================
     Workload scenario
     ========================================================================== */

  const slider = byId('managersRange');
  let previousLoad = HOURS_NEEDED / HOURS_PER_MANAGER;

  function getShiftStatus(managers, load, capacity) {
    if (load > HOURS_PER_MANAGER + 0.05) {
      return {
        className: 'def',
        label: 'Дефицит',
        text: `Не хватает ~${Math.round(HOURS_NEEDED - capacity)} ч работы в день: заявки копятся, ответ уходит на следующий день.`,
        color: '#FF5F3A',
        glow: 'rgba(255,95,58,.22)',
      };
    }
    if (load >= BALANCE_MIN_LOAD) {
      return {
        className: 'bal',
        label: 'Баланс',
        text:
          managers === MIN_MANAGERS
            ? 'Поток закрывается без переработок. Это минимально достаточная смена.'
            : 'Поток закрывается с небольшим запасом.',
        color: '#C6F432',
        glow: 'rgba(198,244,50,.18)',
      };
    }
    return {
      className: 'res',
      label: 'Резерв',
      text: `Запас ~${Math.round(capacity - HOURS_NEEDED)} ч в день: можно держать ответ за 15 минут на горячие заявки и частично гасить пики.`,
      color: '#FFB020',
      glow: 'rgba(255,176,32,.18)',
    };
  }

  function drawGaugeTicks() {
    const pointAt = (distance, hours) => {
      const angle = Math.PI * (1 - hours / GAUGE_MAX_HOURS);
      return [150 + distance * Math.cos(angle), 150 - distance * Math.sin(angle)];
    };

    let ticks = '';
    for (let hours = 0; hours <= GAUGE_MAX_HOURS; hours += 2) {
      const [x1, y1] = pointAt(96, hours);
      const [x2, y2] = pointAt(88, hours);
      ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(255,255,255,.35)" stroke-width="2"/>`;
    }

    const [normX, normY] = pointAt(142, HOURS_PER_MANAGER);
    byId('gaugeTicks').innerHTML =
      `${ticks}<text x="${normX}" y="${normY + 2}" text-anchor="middle" font-size="11" font-weight="700" fill="#C6F432">${HOURS_PER_MANAGER} ч</text>`;
  }

  function renderCrew(count, color) {
    const crew = byId('crew');
    while (crew.children.length > count) crew.lastElementChild.remove();
    while (crew.children.length < count) crew.insertAdjacentHTML('beforeend', personIcon());
    [...crew.children].forEach((icon) => {
      icon.style.color = color;
    });
  }

  function renderScenario() {
    const managers = Number(slider.value);
    const load = HOURS_NEEDED / managers;
    const capacity = managers * HOURS_PER_MANAGER;
    const sliderPercent = ((managers - slider.min) / (slider.max - slider.min)) * 100;
    const needleAngle = (Math.min(load, GAUGE_MAX_HOURS) / GAUGE_MAX_HOURS) * 180 - 90;
    const { className, label, text, color, glow } = getShiftStatus(managers, load, capacity);

    byId('managersCount').textContent = managers;
    byId('capacityHours').textContent = `${capacity} ч`;
    animateNumber(byId('loadHours'), { from: previousLoad, to: load, format: formatDecimal, duration: 500 });
    previousLoad = load;

    byId('needle').style.transform = `rotate(${needleAngle}deg)`;
    byId('status').className = `status ${className}`;
    byId('status').textContent = label;
    byId('statusText').textContent = text;

    slider.style.setProperty('--p', `${sliderPercent}%`);
    slider.style.setProperty('--c', color);
    byId('meterCard').style.setProperty('--glow', glow);

    renderCrew(managers, color);
    queryAll('.presets button').forEach((button) => {
      button.setAttribute('aria-pressed', Number(button.dataset.n) === managers);
    });
  }

  function initScenario() {
    const setManagers = (count) => {
      slider.value = count; // the range input clamps to its own min and max
      renderScenario();
    };

    // A tap on − or + reveals the meter with the same animation as scrolling to it.
    const stepManagers = (step) => {
      setManagers(Number(slider.value) + step);
      const meter = byId('meterCard');
      if (meter.getBoundingClientRect().top < innerHeight) meter.classList.add('in');
    };

    slider.addEventListener('input', renderScenario);
    byId('minus').addEventListener('click', () => stepManagers(-1));
    byId('plus').addEventListener('click', () => stepManagers(1));
    queryAll('.presets button').forEach((button) => {
      button.addEventListener('click', () => setManagers(button.dataset.n));
    });

    drawGaugeTicks();
    renderScenario();
  }

  /* ==========================================================================
     Staff cards
     ========================================================================== */

  function renderStaffCards() {
    byId('staffCards').innerHTML = STAFF_OPTIONS.map(
      ({ count, title, formula, reserve = 0, recommended = false }, index) => {
        const people = Array.from({ length: count }, (_, i) =>
          personIcon({
            className: i >= count - reserve ? 'r' : '',
            style: `transition-delay:${0.3 + i * 0.05}s`,
          }),
        ).join('');

        return `
          <div class="staff-card reveal d${index} ${recommended ? 'main' : ''}">
            ${recommended ? '<span class="tag">Рекомендуем</span>' : ''}
            <div class="n num" data-count="${count}">0</div>
            <div class="t">${title}</div>
            <div class="f">${formula}</div>
            <div class="staff-people" aria-hidden="true">${people}</div>
          </div>`;
      },
    ).join('');
  }

  /* ==========================================================================
     Recommendation dialog
     ========================================================================== */

  function initDialog() {
    const dialog = byId('recommendation');
    const page = queryAll('main, header, footer');
    let previouslyFocused = null;

    /** Freezes the page behind the dialog without a jump when its scrollbar disappears. */
    const setPageLocked = (locked) => {
      const scrollbarWidth = innerWidth - document.documentElement.clientWidth;
      document.body.style.paddingRight = locked ? `${scrollbarWidth}px` : '';
      document.body.style.overflow = locked ? 'hidden' : '';
      page.forEach((element) => {
        element.inert = locked;
      });
    };

    const open = () => {
      previouslyFocused = document.activeElement;
      dialog.classList.add('open');
      dialog.setAttribute('aria-hidden', 'false');
      setPageLocked(true);
      dialog.querySelector('.sheet-body').scrollTop = 0;
      setTimeout(() => dialog.querySelector('.close').focus(), 50);
    };

    const close = () => {
      dialog.classList.remove('open');
      dialog.setAttribute('aria-hidden', 'true');
      setPageLocked(false);
      previouslyFocused?.focus({ preventScroll: true });
    };

    const trapFocus = (event) => {
      const focusable = queryAll('button, a[href]', dialog);
      const first = focusable[0];
      const last = focusable.at(-1);
      const [edge, target] = event.shiftKey ? [first, last] : [last, first];
      if (document.activeElement !== edge) return;
      event.preventDefault();
      target.focus();
    };

    queryAll('[data-rec]').forEach((button) => button.addEventListener('click', open));
    dialog.addEventListener('click', ({ target }) => {
      if (target === dialog || target.closest('[data-close]')) close();
    });
    addEventListener('keydown', (event) => {
      if (!dialog.classList.contains('open')) return;
      if (event.key === 'Escape') close();
      if (event.key === 'Tab') trapFocus(event);
    });
  }

  /* ==========================================================================
     Navigation and scroll effects
     ========================================================================== */

  function initNavigation() {
    const nav = byId('nav');
    const progressBar = byId('progress');
    const links = queryAll('.dots a');

    addEventListener(
      'scroll',
      () => {
        const scrollable = document.documentElement.scrollHeight - innerHeight;
        nav.classList.toggle('solid', scrollY > 20);
        progressBar.style.transform = `scaleX(${scrollable > 0 ? scrollY / scrollable : 0})`;
      },
      { passive: true },
    );

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(({ isIntersecting, target }) => {
          if (!isIntersecting) return;
          links.forEach((link) => link.classList.toggle('on', link.hash === `#${target.id}`));
        });
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    links.forEach((link) => observer.observe(document.querySelector(link.hash)));
  }

  /** Slow background parallax. */
  function initParallax() {
    if (prefersReducedMotion) return;
    const glow = document.querySelector('.glow');
    let isFrameRequested = false;

    addEventListener(
      'scroll',
      () => {
        if (isFrameRequested) return;
        isFrameRequested = true;
        requestAnimationFrame(() => {
          isFrameRequested = false;
          glow.style.setProperty('--gy', `${Math.max(-scrollY * 0.06, -innerHeight * 0.15)}px`);
        });
      },
      { passive: true },
    );
  }

  /** Cursor glow and magnetic buttons, for mouse users only. */
  function initPointerEffects() {
    if (prefersReducedMotion || !matchMedia('(pointer: fine)').matches) return;

    const cursor = byId('cursor');
    addEventListener(
      'pointermove',
      ({ clientX, clientY }) => {
        cursor.style.left = `${clientX}px`;
        cursor.style.top = `${clientY}px`;
      },
      { passive: true },
    );

    queryAll('.btn').forEach((button) => {
      button.addEventListener('pointermove', ({ clientX, clientY }) => {
        const { left, top, width, height } = button.getBoundingClientRect();
        const offsetX = (clientX - left - width / 2) * 0.18;
        const offsetY = (clientY - top - height / 2) * 0.25;
        button.style.transform = `translate(${offsetX}px,${offsetY}px)`;
      });
      button.addEventListener('pointerleave', () => {
        button.style.transform = '';
      });
    });
  }

  /** Redraws everything that depends on the rendered size. */
  function initResponsiveRedraw() {
    new ResizeObserver(() => {
      drawChart();
      fitAllSvgText();
      moveAllPills();
      if (isFunnelVisible) renderFunnel();
    }).observe(chart);
    new ResizeObserver(fitAllSvgText).observe(byId('clock'));

    // Web fonts change button widths once they load.
    document.fonts.ready.then(moveAllPills);
  }

  /* ==========================================================================
     Start
     ========================================================================== */

  renderStaffCards();
  initReveal();
  initFlow();
  initClock();
  initFunnel();
  initScenario();
  initDialog();
  initNavigation();
  initParallax();
  initPointerEffects();
  initResponsiveRedraw();
})();
