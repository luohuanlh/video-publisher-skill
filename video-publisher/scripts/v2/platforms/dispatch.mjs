const prepared = await preparePlatform();
if (!prepared.selected.ok) {
  const failure = {
    blocker: prepared.selected.blocker,
    gates: {
      authenticated: failedGate({ reason: 'page unavailable' }),
      draftIdentity: failedGate({ reason: 'page unavailable' }),
      video: failedGate({ reason: 'page unavailable' }),
    },
  };
  if (phase === 'publish') await emitPublishResult({ ...failure, published: false, finalPublishClicked: false });
  else await emitObservation(failure);
} else if (phase === 'publish') {
  if (publishAuthorized !== true) {
    await emitPublishResult({
      published: false,
      finalPublishClicked: false,
      blocker: typedBlocker('PUBLISH_NOT_AUTHORIZED', 'publish phase requires explicit single-run --publish-authorized'),
    });
  } else if (typeof publishPlatform === 'function') {
    const result = await publishPlatform();
    await emitPublishResult(result);
  } else {
    await emitPublishResult({
      published: false,
      finalPublishClicked: false,
      blocker: typedBlocker('UNSUPPORTED_PHASE', `${platform} does not yet support automated final publish`),
    });
  }
} else {
  const result = await runPlatformPhase();
  await emitObservation(result);
}
