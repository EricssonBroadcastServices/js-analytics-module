// SPDX-FileCopyrightText: 2026 2026 Red Bee Media Ltd <https://www.redbeemedia.com/\>
//
// SPDX-License-Identifier: MIT

import { AnalyticsRNProps } from "../types/types";
import { RedBeeAnalytics } from "../analytics/RedBeeAnalytics";
import { useMemo, useEffect, useRef } from "react";
import { CallbackMap } from "./types";

const HEARTBEAT_MS = 10_000;

function intervalMs(postInterval?: number): number {
  if (!postInterval || postInterval <= 0) return HEARTBEAT_MS;
  return postInterval < 1000 ? postInterval * 1000 : postInterval;
}

export const useRNAnalytics = ({
  options,
  createdOptions,
  playback,
  callbacks: callbacksProps,
}: AnalyticsRNProps) => {
  const redBeeAnalytics = useMemo(() => new RedBeeAnalytics(options), []);
  const currentTimeRef = useRef(0);
  const startedRef = useRef(false);
  const endedRef = useRef(false);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopHeartbeat = () => {
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
  };

  useEffect(() => {
    const sessionId = playback?.playSessionId;
    if (!sessionId) return;
    const percentage = playback?.percentage;
    if (
      typeof percentage === "number" &&
      percentage < Math.random() * 100
    ) {
      return;
    }
    if (playback?.analyticsBaseUrl) {
      redBeeAnalytics.setAnalyticsBaseUrl(playback.analyticsBaseUrl);
    }
    redBeeAnalytics.init(sessionId);
    redBeeAnalytics.created({
      ...createdOptions,
      assetId: playback?.assetId ?? createdOptions.assetId,
      autoplay: playback?.autoplay ?? createdOptions.autoplay,
      streamingTechnology: playback?.streamingTechnology,
      mediaLocator: playback?.mediaLocator,
      analyticsPostInterval: playback?.postInterval,
      exposureBaseUrl:
        playback?.exposureBaseUrl ?? createdOptions.exposureBaseUrl,
    });
    redBeeAnalytics.assetLoaded(playback?.assetId ?? createdOptions.assetId);
    startedRef.current = false;
    endedRef.current = false;

    return () => {
      stopHeartbeat();
      if (startedRef.current && !endedRef.current) {
        redBeeAnalytics.dispose(currentTimeRef.current);
      }
      redBeeAnalytics.destroy();
    };
  }, [playback?.playSessionId]);

  const wrappedCalbacks = useMemo(() => {
    const callOriginal = (key: keyof CallbackMap, args: unknown[]) => {
      const callback = callbacksProps[key];
      if (typeof callback === "function") {
        return callback(...args);
      }
    };

    const startHeartbeat = () => {
      if (heartbeatRef.current) return;
      heartbeatRef.current = setInterval(() => {
        redBeeAnalytics.heartbeat(currentTimeRef.current);
      }, intervalMs(playback?.postInterval));
    };

    const callbacks: CallbackMap = {
      onReady: (...args) => {
        redBeeAnalytics.playerReady("Bitmovin");
        return callOriginal("onReady", args);
      },
      onPlaying: async (...args) => {
        if (!startedRef.current) {
          startedRef.current = true;
          const duration = await playback?.resolveDuration?.().catch(
            () => undefined,
          );
          redBeeAnalytics.playing(duration);
          startHeartbeat();
        } else {
          redBeeAnalytics.resume(currentTimeRef.current);
          startHeartbeat();
        }
        return callOriginal("onPlaying", args);
      },
      onPaused: (...args) => {
        redBeeAnalytics.paused(currentTimeRef.current);
        return callOriginal("onPaused", args);
      },
      onSeeked: (...args) => {
        const event = args[0] as { time?: number } | undefined;
        if (typeof event?.time === "number") {
          currentTimeRef.current = event.time;
        }
        redBeeAnalytics.seeked(currentTimeRef.current);
        return callOriginal("onSeeked", args);
      },
      onStallStarted: (...args) => {
        redBeeAnalytics.buffering(currentTimeRef.current);
        return callOriginal("onStallStarted", args);
      },
      onStallEnded: (...args) => {
        redBeeAnalytics.buffered(currentTimeRef.current);
        return callOriginal("onStallEnded", args);
      },
      onTimeChanged: (...args) => {
        const event = args[0] as { currentTime?: number } | undefined;
        if (typeof event?.currentTime === "number") {
          currentTimeRef.current = event.currentTime;
        }
        return callOriginal("onTimeChanged", args);
      },
      onPlaybackFinished: (...args) => {
        endedRef.current = true;
        stopHeartbeat();
        redBeeAnalytics.mediaEnded(currentTimeRef.current);
        return callOriginal("onPlaybackFinished", args);
      },
      onPlayerError: (...args) => {
        endedRef.current = true;
        stopHeartbeat();
        const event = args[0] as { message?: string } | undefined;
        redBeeAnalytics.playbackError(event?.message, currentTimeRef.current);
        return callOriginal("onPlayerError", args);
      },
      onCastStarted: (...args) => {
        redBeeAnalytics.startCasting();
        return callOriginal("onCastStarted", args);
      },
      onCastStopped: (...args) => {
        redBeeAnalytics.stopCasting();
        return callOriginal("onCastStopped", args);
      },
    };

    const passthrough: (keyof CallbackMap)[] = [
      "onAdBreakFinished",
      "onAdBreakStarted",
      "onAdError",
      "onAdFinished",
      "onAdSkipped",
      "onAdStarted",
      "onAudioChanged",
      "onCastStart",
      "onDestroy",
      "onMuted",
      "onPlay",
      "onPlaybackSpeedChanged",
      "onSeek",
      "onSourceLoaded",
      "onTimeShifted",
      "onUnmuted",
      "onVideoPlaybackQualityChanged",
      "onPlayerWarning",
    ];
    for (const key of passthrough) {
      callbacks[key] = (...args: unknown[]) => callOriginal(key, args);
    }

    return callbacks;
  }, [callbacksProps, playback?.postInterval, redBeeAnalytics]);

  return useMemo(
    () => ({ ...callbacksProps, ...wrappedCalbacks }),
    [callbacksProps, wrappedCalbacks],
  );
};
