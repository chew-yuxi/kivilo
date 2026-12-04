import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/screens/settings_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/kivilo_auth.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:package_info_plus/package_info_plus.dart';

/// Nothing saved on this phone. The real cache reads files, which never finish under
/// the test's fake clock.
class _EmptyCache extends ReadCache {
  @override
  Future<Object?> readForOwner(String owner, String key) async => null;
  @override
  Future<bool> writeForOwner(String owner, String key, Object? value) async =>
      true;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  /// What this phone holds in secure storage: user A signed in, and both A and B,
  /// who has used this phone before, with a saved signature.
  final phone = <String, String>{
    'kivilo.session.v2': jsonEncode({
      'accessToken': 'token-a',
      'refreshToken': 'refresh-a',
      'expiresAt': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
      'user': {
        'id': 'user-a',
        'email': 'a@kivilo.test',
      },
    }),
    'kivilo.signature.user-a': 'signature-a',
    'kivilo.signature.user-b': 'signature-b',
  };

  setUpAll(() async {
    FlutterSecureStorage.setMockInitialValues(phone);
    PackageInfo.setMockInitialValues(
      appName: 'Kivilo',
      packageName: 'one.kivilo.kivilo',
      version: '1.0.0',
      buildNumber: '22',
      buildSignature: '',
    );
    await KiviloAuth.instance.initialize();
  });

  testWidgets('signing out removes your saved signature from the phone', (
    tester,
  ) async {
    expect(KiviloAuth.instance.currentUser?.id, 'user-a');
    await tester.pumpWidget(
      MaterialApp(home: SettingsScreen(api: Api(cache: _EmptyCache()))),
    );
    // The account screen's own requests have nowhere to go and give up.
    await tester.pump(const Duration(seconds: 9));
    await tester.scrollUntilVisible(find.text('Sign out'), 300);
    await tester.tap(find.text('Sign out'));
    await tester.pump(const Duration(seconds: 6));

    expect(KiviloAuth.instance.currentUser, isNull);
    expect(phone, {'kivilo.signature.user-b': 'signature-b'});
  });
}
