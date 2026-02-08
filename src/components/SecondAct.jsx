import { useEffect, useMemo, useState } from 'react';
import '../styles/SecondAct.css';

const YEAR_START = 2019;
const YEAR_END = 2026;

const STORY_BY_YEAR = {
  2020: { title: '初见', text: 'xxxx' },
  2022: { title: '攻坚', text: 'xxx' },
  2024: { title: '荣耀', text: 'xxxx' },
  2026: { title: '重启', text: 'xxx' },
};

const imageModules = import.meta.glob('../public/**/*.{png,jpg,jpeg,webp}', {
  eager: true,
  import: 'default',
});

const imageMapByYear = Object.entries(imageModules).reduce((acc, [path, url]) => {
  const match = path.match(/\/(\d{4})\//);
  if (!match) return acc;
  const year = Number(match[1]);
  if (!acc[year]) acc[year] = [];
  acc[year].push(url);
  return acc;
}, {});

const YEARS = Array.from({ length: YEAR_END - YEAR_START + 1 }, (_, index) => YEAR_START + index);

const TIMELINE = YEARS.map((year) => ({
  year,
  title: STORY_BY_YEAR[year]?.title ?? '旅程',
  text: STORY_BY_YEAR[year]?.text ?? '沿途风景与记忆持续加载中。',
  image: imageMapByYear[year]?.[0] ?? '',
}));

const TRACK_MAX = 100;
const RUN_SPEED = 22;
const CHECKPOINTS = TIMELINE.map((_, index) => (TRACK_MAX / (TIMELINE.length - 1)) * index);

export default function SecondAct({ onReplay, onContinue }) {
  const [distance, setDistance] = useState(0);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'ArrowRight') {
        setIsRunning(true);
      }
    };

    const onKeyUp = (event) => {
      if (event.key === 'ArrowRight') {
        setIsRunning(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    if (!isRunning) return undefined;

    let frameId;
    let lastTime = performance.now();

    const step = (now) => {
      const delta = (now - lastTime) / 1000;
      lastTime = now;

      setDistance((prev) => Math.min(TRACK_MAX, prev + RUN_SPEED * delta));
      frameId = requestAnimationFrame(step);
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [isRunning]);

  useEffect(() => {
    if (distance >= TRACK_MAX && onContinue) {
      onContinue();
    }
  }, [distance, onContinue]);

  const activeIndex = useMemo(() => {
    let index = 0;
    CHECKPOINTS.forEach((value, currentIndex) => {
      if (distance >= value) {
        index = currentIndex;
      }
    });
    return index;
  }, [distance]);

  const current = TIMELINE[activeIndex];
  const roadOffset = (distance * 3.2).toFixed(2);
  const progressRatio = distance / TRACK_MAX;
  const runnerBottomPercent = 8 + progressRatio * 82;

  return (
    <section className="journey-act">
      <div className="journey-act__bg" />
      <div className="journey-act__scanline" />

      <div className="journey-act__inner">
        <header className="journey-hud nes-container is-rounded with-title">
          <p className="title">ACT 02</p>
          <p className="journey-hud__sub">第二幕：旅程（8-bit 像素风）</p>
          <h1>2020 → 2026 / Goodbye Road</h1>
          <p className="journey-hud__hint">按住键盘右方向键，或按住轨道右侧区域，让小人继续奔跑。</p>
        </header>

        <main className="journey-main">
          <section className="journey-track nes-container is-rounded with-title" aria-label="像素旅程主场景">
            <p className="title">Track</p>
            <div
              className="journey-track__road"
              style={{ '--road-offset': `${roadOffset}px` }}
            />

            <div className="journey-track__runner" style={{ bottom: `${runnerBottomPercent}%` }}>
              <div className={`pixel-leader ${isRunning ? 'is-running' : ''}`}>
                <span className="pixel-leader__head" />
                <span className="pixel-leader__body" />
                <span className="pixel-leader__leg pixel-leader__leg--left" />
                <span className="pixel-leader__leg pixel-leader__leg--right" />
              </div>
            </div>

            <div className="journey-track__progress">
              {TIMELINE.map((item, index) => {
                const reached = distance >= CHECKPOINTS[index];
                const nodeBottom = 8 + (CHECKPOINTS[index] / TRACK_MAX) * 82;
                return (
                  <div
                    key={item.year}
                    className={`journey-node ${reached ? 'is-reached' : ''}`}
                    style={{ bottom: `${nodeBottom}%` }}
                  >
                    <span className={`nes-badge ${reached ? 'is-icon' : ''}`}>
                      <span className={`is-dark ${reached ? 'is-success' : ''}`}>{item.year}</span>
                    </span>
                    <span>{item.title}</span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="journey-track__run-zone"
              onMouseDown={() => setIsRunning(true)}
              onMouseUp={() => setIsRunning(false)}
              onMouseLeave={() => setIsRunning(false)}
              onTouchStart={() => setIsRunning(true)}
              onTouchEnd={() => setIsRunning(false)}
              aria-label="按住右侧区域前进"
            >
              <span>▶ RUN</span>
            </button>
          </section>

          <section className="journey-info nes-container is-rounded with-title" aria-live="polite">
            <p className="title">Timeline</p>
            <div className="journey-info__left">
              <p className="journey-info__year">
                <i className="nes-icon coin is-small" /> {current.year}
              </p>
              <h2>{current.title}</h2>
              <p className="journey-info__text">{current.text}</p>
              <p className="journey-info__meaning">
                像素风代表了我们对过去“数字足迹”的怀念，消解了离别的沉重，增加了一份温情和童趣。
              </p>
            </div>

            <div className="journey-info__media">
              {current.image ? (
                <img src={current.image} alt={`${current.year}-${current.title}素材`} />
              ) : (
                <div className="journey-placeholder">
                  <p>待引入图片素材</p>
                </div>
              )}
            </div>
          </section>
        </main>

        <footer className="journey-actions">
          <button type="button" className="nes-btn" onClick={onReplay}>
            回到序章
          </button>
          <button
            type="button"
            className="nes-btn is-primary"
            onClick={() => onContinue?.()}
          >
            进入下一幕
          </button>
        </footer>
      </div>
    </section>
  );
}
