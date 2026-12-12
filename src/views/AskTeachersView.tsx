import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Copy,
  Edit3,
  Headphones,
  NotebookPen,
  Pause,
  Play,
  Plus,
  Send,
  Square,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ALL_TEACHERS,
  formatSeconds,
  getLessonById,
} from '../data';
import type { ActiveVideoState, ChatMessage } from '../data/types';
import { type CitedClipRef, stripAiTokensForPlainText } from '../services/aiInlineParser';
import {
  type LiveAiStatus,
  askTeachersWithHybridAi,
  ensureFirebaseAiReady,
} from '../services/firebaseAi';
import { ASK_STARTERS, type AskModeId } from '../services/localRag';
import { buildAskAnswerAudioSource } from '../services/spokenPassageBuilder';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { useStore } from '../state/store';
import { MarkdownBlock } from '../components/RichScriptureText';
import { type ScriptureHoverTarget, ScripturePopover } from '../components/ScripturePopover';
import { VideoPlayer } from '../components/VideoPlayer';

interface AskTeachersViewProps {
  threadId?: string;
  pendingPrompt?: string | null;
  onClearPendingPrompt: () => void;
  onSelectThread: (threadId?: string) => void;
  onOpenScripture: (ref: string) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onOpenWatch: (videoId: string, seconds?: number, threadId?: string) => void;
  onDockVideo: (video: ActiveVideoState) => void;
}

export const AskTeachersView: React.FC<AskTeachersViewProps> = ({
  threadId,
  pendingPrompt,
  onClearPendingPrompt,
  onSelectThread,
  onOpenScripture,
  onOpenLesson,
  onOpenWatch,
  onDockVideo,
}) => {
  const {
    state,
    setLiveAiEnabled,
    createChatSession,
    selectChatSession,
    renameChatSession,
    deleteChatSession,
    clearAllChats,
    appendChatMessages,
    updateLastAssistantMessage,
    addJournalNote,
    showToast,
  } = useStore();
  const audio = useOptionalAudioReader();

  const [teacherScope, setTeacherScope] = useState('All Teachers');
  const [composer, setComposer] = useState('');
  const [generating, setGenerating] = useState(false);
  const [aiStatus, setAiStatus] = useState<LiveAiStatus | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [expandedClipsMsgIds, setExpandedClipsMsgIds] = useState<Set<string>>(() => new Set());
  const [hoveredScripture, setHoveredScripture] = useState<ScriptureHoverTarget | null>(null);
  const [streamingDraft, setStreamingDraft] = useState<{
    sessionId: string;
    messageId: string;
    text: string;
    modeLabel?: string;
    source?: ChatMessage['source'];
    citedClips?: ChatMessage['citedClips'];
    citedScriptures?: ChatMessage['citedScriptures'];
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const streamedTextRef = useRef('');
  const lastHandledPendingRef = useRef<string | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    ensureFirebaseAiReady().then(setAiStatus).catch(() => {});
  }, [state.liveAiEnabled]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const clearHover = () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      setHoveredScripture(null);
    };
    window.addEventListener('scroll', clearHover, true);
    return () => {
      window.removeEventListener('scroll', clearHover, true);
      clearHover();
    };
  }, []);

  const handleHoverScripture = (ref: string, rect: DOMRect) => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
    }
    const snapshot = {
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      width: rect.width,
      height: rect.height,
    };
    hoverTimerRef.current = window.setTimeout(() => {
      setHoveredScripture({ ref, rect: snapshot });
    }, 180);
  };

  const handleLeaveScripture = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredScripture(null);
  };

  const activeSession = useMemo(() => {
    if (threadId) {
      const byRoute = state.chatSessions.find((s) => s.id === threadId);
      if (byRoute) return byRoute;
    }
    if (state.activeChatId) {
      const byState = state.chatSessions.find((s) => s.id === state.activeChatId);
      if (byState) return byState;
    }
    return null;
  }, [threadId, state.activeChatId, state.chatSessions]);

  const handleDockClipFromAi = (clip: CitedClipRef) => {
    onDockVideo({
      videoId: clip.videoId,
      startSeconds: clip.seconds,
      clipEnd: clip.clipEnd,
      title: clip.title,
      teacher: clip.teacher,
      lessonId: clip.lessonId,
      from: 'ask',
      threadId: activeSession?.id,
    });
    showToast(`Playing ${formatSeconds(clip.seconds)} · ${clip.title}`);
  };

  const handleSubmitQuestion = async (
    rawQuestion: string,
    explicitMode?: AskModeId,
    overrideSessionId?: string,
  ) => {
    const q = rawQuestion.trim();
    if (!q || generating) return;

    if (
      audio?.session.sourceKind === 'spoken-passage' &&
      audio.session.passageId?.startsWith('ask-') &&
      audio.session.status !== 'idle' &&
      audio.session.status !== 'paused'
    ) {
      audio.pauseForExternalMedia();
    }

    const targetSessionId =
      overrideSessionId ?? activeSession?.id ?? createChatSession(teacherScope, q.slice(0, 52));
    if (targetSessionId !== threadId) {
      onSelectThread(targetSessionId);
    }

    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
      createdAt: now,
    };
    const placeholderAssistant: ChatMessage = {
      id: `a-${Date.now() + 1}`,
      role: 'assistant',
      text: 'Searching RCN Academy teachings...',
      modeLabel: 'Thinking...',
      createdAt: now,
    };

    const existingHistory = overrideSessionId ? [] : (activeSession?.messages || []);
    appendChatMessages(targetSessionId, [userMsg, placeholderAssistant], q, teacherScope);
    setComposer('');
    setGenerating(true);
    streamedTextRef.current = '';
    setStreamingDraft({
      sessionId: targetSessionId,
      messageId: placeholderAssistant.id,
      text: placeholderAssistant.text,
      modeLabel: placeholderAssistant.modeLabel,
    });

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
          messagesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }
      });
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const reply = await askTeachersWithHybridAi(
        {
          question: q,
          mode: explicitMode,
          teacherScope,
          history: existingHistory,
          liveAiEnabled: state.liveAiEnabled,
        },
        {
          signal: controller.signal,
          onStart: ({ citedClips, citedScriptures }) => {
            setStreamingDraft((prev) =>
              prev && prev.messageId === placeholderAssistant.id
                ? { ...prev, citedClips, citedScriptures }
                : prev,
            );
          },
          onChunk: (streamedText) => {
            streamedTextRef.current = streamedText;
            setStreamingDraft((prev) =>
              prev && prev.messageId === placeholderAssistant.id
                ? {
                    ...prev,
                    text: streamedText,
                    modeLabel: 'Streaming…',
                    source: 'live-ai',
                  }
                : prev,
            );
          },
        },
      );

      updateLastAssistantMessage(targetSessionId, reply);
    } catch (err) {
      if (controller.signal.aborted) {
        updateLastAssistantMessage(targetSessionId, {
          text: streamedTextRef.current.trim() || 'Generation stopped.',
          modeLabel: 'Stopped',
          source: state.liveAiEnabled ? 'live-ai' : 'local-rag',
        });
      } else {
        const detail =
          err instanceof Error && err.message ? err.message : 'Unable to reach AI service.';
        updateLastAssistantMessage(targetSessionId, {
          text: `Something went wrong while generating an answer (${detail}). Please try asking again or switch to Offline Study Index.`,
          modeLabel: 'Error',
          source: 'local-rag',
        });
      }
    } finally {
      abortRef.current = null;
      setStreamingDraft(null);
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (!pendingPrompt) return;
    if (lastHandledPendingRef.current === pendingPrompt) return;
    lastHandledPendingRef.current = pendingPrompt;
    onClearPendingPrompt();
    const newId = createChatSession(teacherScope, pendingPrompt.slice(0, 52));
    onSelectThread(newId);
    void handleSubmitQuestion(pendingPrompt, undefined, newId);
  }, [pendingPrompt]);

  const statusBadgeText =
    !state.liveAiEnabled || (aiStatus !== null && !aiStatus.ready)
      ? 'Offline Study Index'
      : 'Online AI';

  return (
    <div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 16,
        }}
      >
        <div>
          <span className="eyebrow">Study Companion</span>
          <h1 style={{ fontSize: 'clamp(30px, 4vw, 40px)', marginTop: 4 }}>Ask Teachers</h1>
          <p style={{ color: 'var(--muted)', marginTop: 4, maxWidth: '68ch' }}>
            Grounded answers across Apostle Arome Osayi, Apostle Gideon Odoma, Apostle Daniel
            Ogidi, Apostle Tolu Agboola, Prophet Ezekiel Oiganji, and Rev. Tony George Audu—with
            KJV Scriptures and playable video moments.
          </p>
        </div>

        <div className="chip-row">
          <span className="pill-badge">{statusBadgeText}</span>
          <button
            type="button"
            id="ask-ai-mode-toggle"
            className={`chip ${state.liveAiEnabled ? 'active' : ''}`}
            aria-pressed={state.liveAiEnabled}
            onClick={() => setLiveAiEnabled(!state.liveAiEnabled)}
          >
            {state.liveAiEnabled ? <Wifi size={13} /> : <WifiOff size={13} />}
            {state.liveAiEnabled ? 'Live AI: On' : 'Offline RAG Only'}
          </button>
        </div>
      </div>

      {/* All 6 Teachers Filter Scope */}
      <div className="chip-row" style={{ marginBottom: 20 }}>
        <span className="eyebrow">Voice Scope:</span>
        {(['All Teachers', ...ALL_TEACHERS] as string[]).map((t) => (
          <button
            key={t}
            type="button"
            className={`chip ${teacherScope === t ? 'active' : ''}`}
            onClick={() => setTeacherScope(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="ask-layout">
        {/* Left Thread History Sidebar */}
        <aside className="card ask-sidebar sticky-aside">
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <button
              type="button"
              className="btn sm"
              style={{ flex: 1 }}
              onClick={() => {
                const newId = createChatSession(teacherScope, 'New study chat');
                onSelectThread(newId);
              }}
            >
              <Plus size={14} /> New chat
            </button>
            {state.chatSessions.length > 0 && (
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  clearAllChats();
                  onSelectThread(undefined);
                }}
              >
                Clear all
              </button>
            )}
          </div>

          <span className="eyebrow">Recent Chats ({state.chatSessions.length})</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
            {state.chatSessions.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--muted)' }}>
                Your conversations stay saved locally in this browser.
              </p>
            ) : (
              state.chatSessions.map((sess) => {
                const isActive = activeSession?.id === sess.id;
                const qCount = sess.messages.filter((m) => m.role === 'user').length;
                return (
                  <div key={sess.id}>
                    {renamingId === sess.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          renameChatSession(sess.id, renameDraft);
                          setRenamingId(null);
                        }}
                        style={{ display: 'flex', gap: 6 }}
                      >
                        <input
                          className="input"
                          style={{ padding: '6px 8px', fontSize: 13 }}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          autoFocus
                        />
                        <button type="submit" className="btn sm">
                          Save
                        </button>
                      </form>
                    ) : (
                      <div className={`ask-thread-btn ${isActive ? 'active' : ''}`}>
                        <button
                          type="button"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            textAlign: 'left',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                          onClick={() => {
                            selectChatSession(sess.id);
                            onSelectThread(sess.id);
                          }}
                        >
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {sess.title}
                          </div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                            {qCount} {qCount === 1 ? 'question' : 'questions'} · {sess.teacherScope}
                          </div>
                        </button>

                        <div className="ask-thread-actions">
                          <button
                            type="button"
                            className="ask-thread-action"
                            aria-label="Rename chat"
                            onClick={() => {
                              setRenamingId(sess.id);
                              setRenameDraft(sess.title);
                            }}
                          >
                            <Edit3 size={13} color="var(--muted)" />
                          </button>
                          <button
                            type="button"
                            className="ask-thread-action"
                            aria-label="Delete chat"
                            onClick={() => deleteChatSession(sess.id)}
                          >
                            <Trash2 size={13} color="var(--muted)" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Main Conversation Area */}
        <div>
          {!activeSession || activeSession.messages.length === 0 ? (
            <div className="card" style={{ padding: 22, marginBottom: 20 }}>
              <span className="eyebrow">Try one of these, or ask your own question</span>
              <div className="ask-starters-grid">
                {ASK_STARTERS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className="card"
                    style={{
                      padding: 16,
                      textAlign: 'left',
                      background: 'var(--surface-elevated)',
                    }}
                    onClick={() => {
                      if (st.fillOnly) {
                        setComposer(st.prompt);
                      } else {
                        handleSubmitQuestion(st.prompt, st.mode);
                      }
                    }}
                  >
                    <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                      {st.kind}
                    </span>
                    <h3 style={{ fontSize: 19, margin: '6px 0 4px' }}>{st.title}</h3>
                    <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>{st.prompt}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginBottom: 20 }}>
              {activeSession.messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div
                      key={msg.id}
                      className="card"
                      style={{
                        padding: '14px 18px',
                        background: 'var(--primary-soft)',
                        borderColor: 'var(--primary)',
                        alignSelf: 'flex-end',
                        maxWidth: '88%',
                      }}
                    >
                      <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                        Your Question
                      </span>
                      <p style={{ fontWeight: 600, marginTop: 4 }}>{msg.text}</p>
                    </div>
                  );
                }

                const isStreamingThisMsg = Boolean(
                  streamingDraft &&
                    streamingDraft.sessionId === activeSession.id &&
                    streamingDraft.messageId === msg.id,
                );
                const displayMsg = isStreamingThisMsg && streamingDraft
                  ? {
                      ...msg,
                      text: streamingDraft.text,
                      modeLabel: streamingDraft.modeLabel ?? msg.modeLabel,
                      source: streamingDraft.source ?? msg.source,
                      citedClips: streamingDraft.citedClips ?? msg.citedClips,
                      citedScriptures: streamingDraft.citedScriptures ?? msg.citedScriptures,
                    }
                  : msg;

                const askAudioId = `ask-${displayMsg.id}`;
                const isThisAskActive =
                  audio?.session.sourceKind === 'spoken-passage' &&
                  audio?.session.passageId === askAudioId &&
                  audio?.session.status !== 'idle';
                const isThisAskPlaying =
                  isThisAskActive &&
                  (audio?.session.status === 'playing' ||
                    audio?.session.status === 'loading-script' ||
                    audio?.session.status === 'synthesizing');

                const showAllClips = expandedClipsMsgIds.has(displayMsg.id);
                const clips = displayMsg.citedClips || [];
                const inlineClips = showAllClips ? clips : clips.slice(0, 2);
                const primaryLessonId = clips.find((c) => c.lessonId)?.lessonId;
                const primaryLesson = primaryLessonId ? getLessonById(primaryLessonId) : undefined;

                return (
                  <article key={displayMsg.id} className="card" style={{ padding: 22 }}>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 12,
                      }}
                    >
                      <div className="chip-row">
                        <span className="pill-badge pill-badge--primary">
                          {displayMsg.modeLabel || 'Grounded Q&A'}
                        </span>
                        <span className="pill-badge">
                          {displayMsg.source === 'live-ai'
                            ? 'Online AI'
                            : 'Local RAG · Grounded Offline'}
                        </span>
                      </div>

                      <div className="chip-row">
                        {audio && !isStreamingThisMsg && (
                          <button
                            type="button"
                            className={`btn secondary sm bb-listen-btn ${isThisAskActive ? 'is-playing' : ''}`}
                            data-testid="ask-listen-btn"
                            aria-label={
                              isThisAskPlaying
                                ? 'Pause audio narration of this answer'
                                : 'Listen to this answer read aloud'
                            }
                            onClick={() => {
                              if (isThisAskActive) {
                                audio.togglePlayPause();
                              } else {
                                void audio.playSpokenPassage(
                                  buildAskAnswerAudioSource(
                                    displayMsg,
                                    activeSession.id,
                                    activeSession.title,
                                  ),
                                );
                              }
                            }}
                          >
                            {isThisAskPlaying ? (
                              <Pause size={13} aria-hidden="true" />
                            ) : (
                              <Headphones size={13} aria-hidden="true" />
                            )}
                            <span>
                              {isThisAskPlaying
                                ? 'Listening'
                                : isThisAskActive
                                  ? 'Paused'
                                  : 'Listen'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => {
                            const clean = stripAiTokensForPlainText(displayMsg.text, clips);
                            navigator.clipboard?.writeText(clean).catch(() => {});
                            showToast('Answer copied to clipboard');
                          }}
                        >
                          <Copy size={13} /> Copy
                        </button>
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => {
                            const clean = stripAiTokensForPlainText(displayMsg.text, clips);
                            addJournalNote({
                              type: 'ai-save',
                              title: activeSession.title,
                              subtitle: `Ask Teachers · ${displayMsg.modeLabel || 'Study Answer'}`,
                              body: clean,
                            });
                            showToast('Saved answer to Study Journal');
                          }}
                        >
                          <BookmarkPlus size={13} /> Save to Journal
                        </button>
                      </div>
                    </div>

                    <MarkdownBlock
                      text={displayMsg.text}
                      citedClips={clips}
                      onOpenScripture={onOpenScripture}
                      onHoverScripture={handleHoverScripture}
                      onLeaveScripture={handleLeaveScripture}
                      onOpenClip={handleDockClipFromAi}
                    />

                    {displayMsg.citedScriptures && displayMsg.citedScriptures.length > 0 && (
                      <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                        <span className="eyebrow">Cited KJV Scriptures (Hover or click to preview)</span>
                        <div className="chip-row" style={{ marginTop: 8 }}>
                          {displayMsg.citedScriptures.map((s) => (
                            <button
                              key={s.ref}
                              type="button"
                              className="chip"
                              onClick={() => {
                                handleLeaveScripture();
                                onOpenScripture(s.ref);
                              }}
                              onMouseEnter={(e) =>
                                handleHoverScripture(s.ref, e.currentTarget.getBoundingClientRect())
                              }
                              onMouseLeave={handleLeaveScripture}
                              onFocus={(e) =>
                                handleHoverScripture(s.ref, e.currentTarget.getBoundingClientRect())
                              }
                              onBlur={handleLeaveScripture}
                            >
                              {s.ref}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {clips.length > 0 && (
                      <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 8,
                          }}
                        >
                          <span className="eyebrow">Grounded Video Clips ({clips.length})</span>
                          {clips.length > 2 && (
                            <button
                              type="button"
                              className="link-btn"
                              style={{ fontSize: 12.5 }}
                              onClick={() =>
                                setExpandedClipsMsgIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(displayMsg.id)) next.delete(displayMsg.id);
                                  else next.add(displayMsg.id);
                                  return next;
                                })
                              }
                            >
                              {showAllClips ? 'Show fewer clips' : `Show all ${clips.length} clips`}
                            </button>
                          )}
                        </div>

                        {inlineClips.map((c, cIdx) => (
                          <div key={`${c.videoId}-${c.seconds}-${cIdx}`} style={{ marginBottom: 10 }}>
                            <VideoPlayer
                              videoId={c.videoId}
                              startSeconds={c.seconds}
                              clipEnd={c.clipEnd}
                              title={`${c.title} · ${c.teacher}`}
                              posterLabel={`Play ${formatSeconds(c.seconds)}–${formatSeconds(c.clipEnd)} · ${c.title}`}
                              onDockToTop={() => handleDockClipFromAi(c)}
                              onOpenWatch={() =>
                                onOpenWatch(c.videoId, c.seconds, activeSession.id)
                              }
                            />
                          </div>
                        ))}

                        {clips.length > 2 && !showAllClips && (
                          <div className="chip-row" style={{ marginTop: 8 }}>
                            {clips.slice(2).map((c, idx) => (
                              <button
                                key={`${c.videoId}-${c.seconds}-${idx}`}
                                type="button"
                                className="chip"
                                onClick={() => onOpenWatch(c.videoId, c.seconds, activeSession.id)}
                              >
                                <Play size={11} /> {formatSeconds(c.seconds)} · {c.title}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {primaryLesson && (
                      <div style={{ marginTop: 14 }}>
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => onOpenLesson(primaryLesson.pathId, primaryLesson.id)}
                        >
                          <NotebookPen size={14} /> Go to lesson: {primaryLesson.title} →
                        </button>
                      </div>
                    )}

                    {displayMsg.followUps && displayMsg.followUps.length > 0 && (
                      <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                        <span className="eyebrow">Continue Studying</span>
                        <div className="chip-row" style={{ marginTop: 8 }}>
                          {displayMsg.followUps.map((f) => (
                            <button
                              key={f}
                              type="button"
                              className="chip ask-followup-chip"
                              onClick={() => handleSubmitQuestion(f)}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}

          {/* Composer */}
          <form
            className="card"
            style={{ padding: 16 }}
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitQuestion(composer);
            }}
          >
            <label htmlFor="ask-composer" className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
              Your Question
            </label>
            <textarea
              id="ask-composer"
              className="textarea"
              style={{ minHeight: 84 }}
              placeholder="Ask about the teaching, request a small-group outline, or connect two scriptures..."
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmitQuestion(composer);
                }
              }}
            />
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginTop: 10,
              }}
            >
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                An AI study aid grounded in RCN teachings. Click any Bible verse for an instant KJV
                overlay or any gold timestamp pill to play in-app.
              </span>
              {generating ? (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => abortRef.current?.abort()}
                >
                  <Square size={14} /> Stop generating
                </button>
              ) : (
                <button type="submit" className="btn" disabled={!composer.trim()}>
                  <Send size={14} /> Ask Teachers
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      <ScripturePopover target={hoveredScripture} />
    </div>
  );
};
