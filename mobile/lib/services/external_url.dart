import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import 'api_failure.dart';

typedef UrlLauncherFn = Future<bool> Function(Uri uri, {LaunchMode mode});

@visibleForTesting
UrlLauncherFn? debugUrlLauncherOverride;

bool _opening = false;

Future<bool> _defaultLaunch(
  Uri uri, {
  LaunchMode mode = LaunchMode.platformDefault,
}) => launchUrl(uri, mode: mode);

/// Resolves [path] against the configured web origin, defaulting to the
/// production app host when [Config.apiBase] is blank (such as in tests).
Uri kiviloWebUri(String path, {String? base}) {
  final raw = (base ?? Config.apiBase).trim();
  final origin = raw.isEmpty ? 'https://my.kivilo.app' : raw;
  return Uri.parse(origin).resolve(path);
}

Future<bool> _tryLaunch(
  UrlLauncherFn launch,
  Uri uri,
  LaunchMode mode,
) async {
  try {
    return await launch(uri, mode: mode);
  } on PlatformException {
    return false;
  }
}

/// Opens [uri] in an external browser first, falling back to an in-app browser
/// sheet for HTTP(S) links when external switching is unavailable or refused.
/// Throws an [ApiFailure] rather than a programmer [StateError] when the device
/// cannot open the link so expected OS refusals are not reported as crashes.
Future<void> openWebUrl(
  Uri uri, {
  required String failureMessage,
  bool allowInAppFallback = true,
  UrlLauncherFn? launcher,
}) async {
  if (_opening) return;
  _opening = true;
  try {
    final launch = launcher ?? debugUrlLauncherOverride ?? _defaultLaunch;
    if (await _tryLaunch(launch, uri, LaunchMode.externalApplication)) {
      return;
    }
    final isHttp = uri.scheme == 'https' || uri.scheme == 'http';
    if (allowInAppFallback &&
        isHttp &&
        await _tryLaunch(launch, uri, LaunchMode.inAppBrowserView)) {
      return;
    }
    throw ApiFailure(failureMessage, null);
  } finally {
    _opening = false;
  }
}
