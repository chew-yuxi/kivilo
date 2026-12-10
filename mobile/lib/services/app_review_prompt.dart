import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:in_app_review/in_app_review.dart';
import 'package:path_provider/path_provider.dart';

enum ReviewTrigger { signedReport, stagingBatch }

/// Requests a native App Store / Google Play review prompt only after genuine
/// moments of completion relief, bounded by a local 60-day cooldown.
class AppReviewPrompt {
  AppReviewPrompt._();

  static const Duration cooldown = Duration(days: 60);

  static bool _inFlight = false;
  static Future<bool> Function()? _isAvailableOverride;
  static Future<void> Function()? _requestReviewOverride;
  static DateTime Function()? _nowOverride;
  static Future<Directory> Function()? _supportDirOverride;
  static bool _enabledInTests = false;

  static Future<void> maybeRequest({required ReviewTrigger trigger}) async {
    if (kIsWeb) return;
    if (defaultTargetPlatform != TargetPlatform.iOS &&
        defaultTargetPlatform != TargetPlatform.android) {
      return;
    }
    if (Platform.environment.containsKey('FLUTTER_TEST') && !_enabledInTests) {
      return;
    }
    if (_inFlight) return;
    _inFlight = true;
    try {
      final now = (_nowOverride ?? () => DateTime.now().toUtc())().toUtc();
      final dir = await (_supportDirOverride ?? getApplicationSupportDirectory)();
      final file = File('${dir.path}/review_prompt_v1.json');
      DateTime? lastPromptedAt;
      if (file.existsSync()) {
        try {
          final raw = jsonDecode(file.readAsStringSync());
          if (raw is Map && raw['lastPromptedAt'] is String) {
            lastPromptedAt =
                DateTime.tryParse(raw['lastPromptedAt'] as String)?.toUtc();
          }
        } catch (_) {
          // Corrupt storage must never block signing or staging flows.
        }
      }
      if (lastPromptedAt != null && now.difference(lastPromptedAt) < cooldown) {
        return;
      }
      final available =
          await (_isAvailableOverride ?? InAppReview.instance.isAvailable)();
      if (!available) return;
      file.parent.createSync(recursive: true);
      file.writeAsStringSync(
        jsonEncode({
          'lastPromptedAt': now.toUtc().toIso8601String(),
          'lastTrigger': trigger.name,
        }),
      );
      await (_requestReviewOverride ?? InAppReview.instance.requestReview)();
    } catch (_) {
      // Never let native review prompt failures interrupt handover or staging.
    } finally {
      _inFlight = false;
    }
  }

  @visibleForTesting
  static void configureForTesting({
    Future<bool> Function()? isAvailable,
    Future<void> Function()? requestReview,
    DateTime Function()? now,
    Future<Directory> Function()? supportDir,
    bool enabledInTests = true,
  }) {
    _isAvailableOverride = isAvailable;
    _requestReviewOverride = requestReview;
    _nowOverride = now;
    _supportDirOverride = supportDir;
    _enabledInTests = enabledInTests;
  }

  @visibleForTesting
  static void resetForTesting() {
    _isAvailableOverride = null;
    _requestReviewOverride = null;
    _nowOverride = null;
    _supportDirOverride = null;
    _enabledInTests = false;
    _inFlight = false;
  }
}
