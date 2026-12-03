import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

/// Persists first-launch walkthrough and marketing tour visibility flags
/// locally on device, following [AppAppearance] storage conventions.
class AppWalkthrough {
  AppWalkthrough._();

  static bool needsAppWelcome = false;
  static bool needsMarketingTour = false;

  static Future<File> _file() async =>
      File('${(await getApplicationSupportDirectory()).path}/walkthrough_v1.json');

  static Future<void> load() async {
    try {
      final file = await _file();
      if (!await file.exists()) {
        needsAppWelcome = true;
        needsMarketingTour = true;
        return;
      }
      final raw = jsonDecode(await file.readAsString());
      if (raw is! Map) {
        needsAppWelcome = true;
        needsMarketingTour = true;
        return;
      }
      needsAppWelcome = raw['appWelcomeSeen'] != true;
      needsMarketingTour = raw['marketingTourSeen'] != true;
    } catch (_) {
      // Bare widget tests run without platform storage plugins.
      needsAppWelcome = false;
      needsMarketingTour = false;
    }
  }

  static Future<void> _save() async {
    try {
      final file = await _file();
      await file.writeAsString(
        jsonEncode({
          'appWelcomeSeen': !needsAppWelcome,
          'marketingTourSeen': !needsMarketingTour,
        }),
      );
    } catch (_) {
      // Bare widget tests ignore platform storage failures.
    }
  }

  static Future<void> markAppWelcomeSeen() {
    needsAppWelcome = false;
    final save = _save();
    unawaited(save);
    return save;
  }

  static Future<void> markMarketingTourSeen() {
    needsMarketingTour = false;
    final save = _save();
    unawaited(save);
    return save;
  }

  @visibleForTesting
  static void setForTesting({bool? welcome, bool? marketingTour}) {
    if (welcome != null) needsAppWelcome = welcome;
    if (marketingTour != null) needsMarketingTour = marketingTour;
  }
}
