export function getOfflineLocalRtcConfig(): RTCConfiguration {
  return {
    iceServers: [],
    iceCandidatePoolSize: 0,
  };
}

export function getDefaultRemoteRtcConfig(): RTCConfiguration {
  return {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302'] },
    ],
    iceCandidatePoolSize: 2,
  };
}
