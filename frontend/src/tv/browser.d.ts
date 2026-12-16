import type { RemoteSnapshot } from './state/types.ts'

export interface TvRemote {
  press(button: string): boolean | void
  voice(text: string, alternatives?: string[]): unknown
  channel(number: number): unknown
  say(text: string, reply?: string): unknown
  speech(on?: boolean): boolean
  state(): RemoteSnapshot
  goto(screen: string): void
  fastForward(): unknown
  fastForwardUndo(): unknown
  tasteDemo(): void
  subscribe(listener: (state: RemoteSnapshot) => void): () => void
  fromOutside(message: unknown): void
}

interface YouTubePlayer {
  loadModule(name: string): void
  unloadModule(name: string): void
  setOption(module: string, option: string, value: unknown): void
  setVolume(volume: number): void
  unMute(): void
  mute(): void
  playVideo(): void
  pauseVideo(): void
  loadVideoById(video: { videoId: string; startSeconds: number }): void
  getPlayerState(): number
  getCurrentTime(): number
  getDuration(): number
}

declare global {
  interface Window {
    TVRemote?: TvRemote
    onYouTubeIframeAPIReady?: () => void
    YT?: { Player: new (element: string | HTMLElement, options: {
      width: number; height: number; playerVars: Record<string, number>
      events: { onReady(): void; onStateChange(event: { data: number }): void; onError(event: { data: number }): void }
    }) => YouTubePlayer }
  }
}
