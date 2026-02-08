import { useEffect, useMemo, useRef, useState } from 'react';
import '../styles/ThirdAct.css';

const TRACKS = [
  {
    name: '低音轨 · Harbor Bass',
    type: 'sine',
    gain: 0.08,
    duration: 0.24,
    notes: [164.81, 164.81, null, 196.0, 220.0, null, 196.0, 164.81],
  },
  {
    name: '和弦轨 · Glass Pad',
    type: 'triangle',
    gain: 0.06,
    duration: 0.55,
    notes: [261.63, null, 293.66, null, 329.63, null, 293.66, null],
  },
  {
    name: '分解轨 · Pixel Arp',
    type: 'square',
    gain: 0.05,
    duration: 0.18,
    notes: [523.25, 587.33, 659.25, 698.46, 783.99, 698.46, 659.25, 587.33],
  },
  {
    name: '铃声轨 · Bright Bell',
    type: 'sawtooth',
    gain: 0.04,
    duration: 0.2,
    notes: [null, 1046.5, null, 1174.66, null, 1318.51, null, 1567.98],
  },
];

const TEAM_NOTES = [
  {
    id: 'm1',
    name: '林晓',
    role: '前端搭档',
    avatar: '林',
    color: '#7ecbff',
    note: '你总能把复杂问题拆成温柔的步骤，这份稳定感会一直照亮我们。',
  },
  {
    id: 'm2',
    name: '阿哲',
    role: '后端守门员',
    avatar: '哲',
    color: '#ff9fd0',
    note: '代码会重构，系统会重启，但你带给团队的信任感不会下线。',
  },
  {
    id: 'm3',
    name: 'Mika',
    role: '设计伙伴',
    avatar: 'M',
    color: '#b6a4ff',
    note: '谢谢你把每个“差不多”都改成“值得被记住”，下个项目也请继续发光。',
  },
  {
    id: 'm4',
    name: '阿远',
    role: '测试工程师',
    avatar: '远',
    color: '#8ff0c9',
    note: '你让我们相信：认真不是慢，而是让彼此都能安心往前。',
  },
  {
    id: 'm5',
    name: 'Rita',
    role: '产品经理',
    avatar: 'R',
    color: '#ffd08c',
    note: '愿你下一段旅程里，目标清晰、心情轻盈，依旧保持这份真诚。',
  },
  {
    id: 'm6',
    name: '全体同伴',
    role: '项目组',
    avatar: '∞',
    color: '#9edbff',
    note: '哪怕旅程重启，这些温暖记忆都会留在你的个人数据库，永久可读。',
  },
];

const ENVELOPE_LAYOUT = [
  { x: '8%', y: '16%', r: '-7deg', d: '0s' },
  { x: '32%', y: '8%', r: '6deg', d: '0.3s' },
  { x: '58%', y: '18%', r: '-5deg', d: '0.8s' },
  { x: '75%', y: '38%', r: '7deg', d: '0.5s' },
  { x: '46%', y: '56%', r: '-4deg', d: '1.1s' },
  { x: '16%', y: '46%', r: '5deg', d: '1.5s' },
];

function playEnvelopeTone(context) {
  const now = context.currentTime;
  const oscillator = context.createOscillator();
  const gainNode = context.createGain();

  oscillator.type = 'triangle';
  oscillator.frequency.setValueAtTime(659.25, now);
  oscillator.frequency.exponentialRampToValueAtTime(987.77, now + 0.13);

  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.exponentialRampToValueAtTime(0.05, now + 0.01);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

  oscillator.connect(gainNode);
  gainNode.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.28);
}

function scheduleTrackNote(context, track, frequency, when) {
  const oscillator = context.createOscillator();
  const gainNode = context.createGain();

  oscillator.type = track.type;
  oscillator.frequency.setValueAtTime(frequency, when);

  gainNode.gain.setValueAtTime(0.0001, when);
  gainNode.gain.exponentialRampToValueAtTime(track.gain, when + 0.02);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, when + track.duration);

  oscillator.connect(gainNode);
  gainNode.connect(context.destination);
  oscillator.start(when);
  oscillator.stop(when + track.duration + 0.02);
}

export default function ThirdAct({ onReplay, onBack }) {
  const [activeId, setActiveId] = useState(null);
  const [openedIds, setOpenedIds] = useState([]);
  const [isMuted, setIsMuted] = useState(false);

  const audioContextRef = useRef(null);
  const sequencerRef = useRef(null);
  const stepRef = useRef(0);

  const unlockedTracks = Math.min(openedIds.length, TRACKS.length);
  const allOpened = openedIds.length === TEAM_NOTES.length;

  const activeMessage = useMemo(
    () => TEAM_NOTES.find((message) => message.id === activeId) ?? null,
    [activeId],
  );

  useEffect(() => {
    return () => {
      if (sequencerRef.current) {
        window.clearInterval(sequencerRef.current);
      }
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => null);
      }
    };
  }, []);

  useEffect(() => {
    if (!audioContextRef.current || isMuted) {
      if (sequencerRef.current) {
        window.clearInterval(sequencerRef.current);
        sequencerRef.current = null;
      }
      return;
    }

    if (unlockedTracks === 0) {
      return;
    }

    if (sequencerRef.current) {
      return;
    }

    sequencerRef.current = window.setInterval(() => {
      const context = audioContextRef.current;
      if (!context) {
        return;
      }

      const step = stepRef.current % 8;
      const when = context.currentTime + 0.04;

      TRACKS.slice(0, unlockedTracks).forEach((track) => {
        const note = track.notes[step];
        if (note) {
          scheduleTrackNote(context, track, note, when);
        }
      });

      stepRef.current += 1;
    }, 340);

    return () => {
      if (sequencerRef.current) {
        window.clearInterval(sequencerRef.current);
        sequencerRef.current = null;
      }
    };
  }, [unlockedTracks, isMuted]);

  const ensureAudioReady = async () => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return null;
    }

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContextClass();
    }

    if (audioContextRef.current.state === 'suspended') {
      await audioContextRef.current.resume();
    }

    return audioContextRef.current;
  };

  const openMessage = async (id) => {
    setActiveId(id);

    const isNewMessage = !openedIds.includes(id);
    if (!isNewMessage) {
      return;
    }

    setOpenedIds((prev) => [...prev, id]);

    try {
      const context = await ensureAudioReady();
      if (context && !isMuted) {
        playEnvelopeTone(context);
      }
    } catch (error) {
      console.error('音轨初始化失败', error);
    }
  };

  return (
    <section className="third-act">
      <div className="third-act__noise" />

      <header className="third-act__header board-panel">
        <p className="third-act__label">ACT 03 · 回响 / 数字港湾</p>
        <h1>Farewell.exe / Chapter Three</h1>
        <p className="third-act__sub">
          这里漂浮着被珍藏的真心话。每一次点开，都让告别更像一场温暖合奏。
        </p>

        <div className="third-act__stats" role="status" aria-live="polite">
          <span>已回收信封 {openedIds.length}/{TEAM_NOTES.length}</span>
          <span>已解锁音轨 {unlockedTracks}/{TRACKS.length}</span>
        </div>
      </header>

      <main className="third-act__layout">
        <section className="board-panel third-act__harbor" aria-label="漂流信封留言板">
          <p className="third-act__tip">点击任意信封，读取一段被保存的回响。</p>

          <div className="third-act__sea">
            {TEAM_NOTES.map((message, index) => {
              const layout = ENVELOPE_LAYOUT[index % ENVELOPE_LAYOUT.length];
              const opened = openedIds.includes(message.id);

              return (
                <button
                  key={message.id}
                  type="button"
                  className={`third-act__envelope ${opened ? 'is-opened' : ''}`}
                  style={{
                    '--x': layout.x,
                    '--y': layout.y,
                    '--rotate': layout.r,
                    '--delay': layout.d,
                  }}
                  onClick={() => openMessage(message.id)}
                  aria-label={`打开${message.name}的留言`}
                >
                  <span>{opened ? '已读回响' : '漂流信封'}</span>
                </button>
              );
            })}
          </div>

          <div className="third-act__meaning">
            <strong>寓意：</strong>
            <span>哪怕旅程重启，这些温暖记忆和支持也会永久存进你的个人数据库。</span>
          </div>
        </section>

        <aside className="board-panel third-act__synth" aria-label="合成器进度">
          <h2>角落合成器</h2>
          <p>每点开一条留言，背景旋律就增加一条乐器音轨。</p>

          <ul>
            {TRACKS.map((track, index) => (
              <li key={track.name} className={index < unlockedTracks ? 'is-unlocked' : ''}>
                <span>{track.name}</span>
                <em>{index < unlockedTracks ? '已加入' : '待解锁'}</em>
              </li>
            ))}
          </ul>

          {allOpened ? (
            <p className="third-act__final-song">🎵 全部留言已点亮，完整乐曲正在奏响。</p>
          ) : (
            <p className="third-act__final-song">继续打开信封，完成这首欢快合奏。</p>
          )}

          <button
            type="button"
            className="board-btn board-btn--ghost"
            onClick={() => setIsMuted((prev) => !prev)}
          >
            {isMuted ? '恢复播放' : '静音'}
          </button>
        </aside>
      </main>

      {activeMessage ? (
        <div className="third-act__modal" role="dialog" aria-modal="true" aria-label="团队留言">
          <div className="third-act__modal-card board-panel">
            <button type="button" className="third-act__modal-close" onClick={() => setActiveId(null)}>
              ×
            </button>

            <div className="third-act__profile">
              <div className="third-act__avatar" style={{ '--avatar': activeMessage.color }}>
                {activeMessage.avatar}
              </div>
              <div>
                <strong>{activeMessage.name}</strong>
                <p>{activeMessage.role}</p>
              </div>
            </div>

            <blockquote>{activeMessage.note}</blockquote>
          </div>
        </div>
      ) : null}

      <footer className="third-act__footer">
        <button type="button" className="board-btn" onClick={onBack}>
          返回第二幕
        </button>
        <button type="button" className="board-btn board-btn--primary" onClick={onReplay}>
          重新开始
        </button>
      </footer>
    </section>
  );
}
