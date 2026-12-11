import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:in_app_purchase_storekit/store_kit_2_wrappers.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'api.dart';

/// Optional store releases follow the account's distribution channel. Play
/// includes eligible testers and staged rollouts in its on-device answer.
Future<String?> availableStoreUpdate() async {
  try {
    if (defaultTargetPlatform == TargetPlatform.android) {
      const play = MethodChannel('one.kivilo.kivilo/store_update');
      final available = await play
          .invokeMethod<bool>('available')
          .timeout(const Duration(seconds: 8));
      return available == true
          ? 'https://play.google.com/store/apps/details?id=one.kivilo.kivilo'
          : null;
    }
    if (defaultTargetPlatform != TargetPlatform.iOS) return null;
    final info = await PackageInfo.fromPlatform();
    if (info.installerStore != 'com.apple') return null;
    // StoreKit uses alpha-3 codes. The App Store lookup takes alpha-2.
    final country = switch (await Storefront().countryCode()) {
      'SGP' => 'sg',
      'MYS' => 'my',
      _ => null,
    };
    if (country == null) return null;
    final client = Dio();
    try {
      final response = await client
          .get<String>(
            'https://itunes.apple.com/lookup',
            queryParameters: {'id': '6821514302', 'country': country},
            options: Options(responseType: ResponseType.plain),
          )
          .timeout(const Duration(seconds: 8));
      final listing = jsonDecode(response.data!) as Map<String, dynamic>;
      final results = listing['results'] as List;
      if (results.length != 1) return null;
      final system = RegExp(
        r'\b\d+(?:\.\d+){1,2}\b',
      ).firstMatch(Platform.operatingSystemVersion)?.group(0);
      return appStoreOffersUpdate(
            results.single as Map<String, dynamic>,
            installed: info.version,
            system: system,
          )
          ? 'https://apps.apple.com/$country/app/id6821514302'
          : null;
    } finally {
      client.close(force: true);
    }
  } catch (error) {
    debugPrint('Store availability check: $error');
    return null;
  }
}

bool appStoreOffersUpdate(
  Map<String, dynamic> listing, {
  required String installed,
  required String? system,
}) {
  if (listing['bundleId'] != 'one.kivilo.kivilo' ||
      listing['trackId'] != 6821514302) {
    return false;
  }
  final version = _compareVersions(listing['version'], installed);
  final compatibility = _compareVersions(system, listing['minimumOsVersion']);
  return version != null &&
      version > 0 &&
      compatibility != null &&
      compatibility >= 0;
}

int? _compareVersions(Object? left, Object? right) {
  final pattern = RegExp(r'^\d+(?:\.\d+){0,2}$');
  if (left is! String ||
      right is! String ||
      !pattern.hasMatch(left) ||
      !pattern.hasMatch(right)) {
    return null;
  }
  final a = left.split('.').map(int.parse).toList();
  final b = right.split('.').map(int.parse).toList();
  for (var i = 0; i < 3; i++) {
    final order = (i < a.length ? a[i] : 0).compareTo(i < b.length ? b[i] : 0);
    if (order != 0) return order;
  }
  return 0;
}

/// The store page to send this build to, or null when it may keep running. The server
/// holds a minimum build per platform, so an old build can be retired without shipping
/// anything to it. Shorebird patches cannot do this job: a build with no wall in it, or
/// a change a patch cannot carry, needs the store.
///
/// Fails open. Offline, an error, or a response this build does not understand all mean
/// no wall: an inspector is offline by default, and a check that could lock them out of a
/// walkthrough would do more harm than an old build.
Future<String?> requiredUpdateUrl(Api api) async {
  try {
    final config = await api.appConfig();
    final info = await PackageInfo.fromPlatform();
    return updateUrlFor(
      config,
      platform: defaultTargetPlatform,
      build: int.parse(info.buildNumber),
    );
  } catch (error) {
    debugPrint('update check error: $error');
    return null;
  }
}

/// The store page when the server names a newer build live in this platform's store, or
/// null. The store's own answer ([availableStoreUpdate]) never reaches Android builds made
/// before the Play check, or App Store accounts outside Singapore and Malaysia; this
/// reaches every build that has it. Fails open like [requiredUpdateUrl].
Future<String?> newerStoreBuildUrl(Api api) async {
  try {
    final config = await api.appConfig();
    final info = await PackageInfo.fromPlatform();
    return updateUrlFor(
      config,
      platform: defaultTargetPlatform,
      build: int.parse(info.buildNumber),
      below: 'latestBuild',
    );
  } catch (error) {
    debugPrint('latest build check error: $error');
    return null;
  }
}

/// The store page when [build] is below the platform's [below] build: `minBuild` for the
/// wall, `latestBuild` for the optional offer.
String? updateUrlFor(
  Map<String, dynamic> config, {
  required TargetPlatform platform,
  required int build,
  String below = 'minBuild',
}) {
  final entry =
      config[platform == TargetPlatform.iOS ? 'ios' : 'android']
          as Map<String, dynamic>;
  return build < (entry[below] as int) ? entry['storeUrl'] as String : null;
}
