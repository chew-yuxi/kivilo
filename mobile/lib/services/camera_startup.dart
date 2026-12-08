/// Serializes camera startup across lifecycle changes and permission prompts.
/// A denied permission needs a deliberate retry, not another automatic resume.
class CameraStartup {
  Future<void>? _opening;
  bool _permissionDenied = false;
  bool _resumeRequested = false;
  bool _explicitRetryRequested = false;

  void markPermissionDenied() {
    _permissionDenied = true;
    _resumeRequested = false;
    _explicitRetryRequested = false;
  }

  Future<void> open(
    Future<bool> Function() attempt, {
    bool explicitRetry = false,
  }) {
    if (explicitRetry) _permissionDenied = false;
    if (_permissionDenied) return Future<void>.value();
    final opening = _opening;
    if (opening != null) {
      if (explicitRetry) {
        _explicitRetryRequested = true;
      } else {
        _resumeRequested = true;
      }
      return opening;
    }
    late final Future<void> next;
    next = _run(attempt).whenComplete(() {
      if (identical(_opening, next)) _opening = null;
    });
    _opening = next;
    return next;
  }

  Future<void> _run(Future<bool> Function() attempt) async {
    try {
      var opened = await attempt();
      while (!_permissionDenied &&
          (_explicitRetryRequested || (!opened && _resumeRequested))) {
        _explicitRetryRequested = false;
        _resumeRequested = false;
        opened = await attempt();
      }
    } finally {
      _resumeRequested = false;
      _explicitRetryRequested = false;
    }
  }
}
