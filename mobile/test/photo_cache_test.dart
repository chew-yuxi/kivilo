import 'dart:async';
import 'dart:io';

import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/services/api_failure.dart';
import 'package:kivilo/services/error_reporter.dart';
import 'package:kivilo/services/photo_cache.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late HttpServer server;
  late Directory root;
  final requests = <Uri>[];
  var expired = false;
  Completer<HttpResponse>? delayedResponse;

  setUpAll(() async {
    // The test binding answers every real request with 400; this test needs a server.
    HttpOverrides.global = null;
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    server.listen((request) {
      requests.add(request.uri);
      final response = request.response;
      if (delayedResponse case final pending?) {
        delayedResponse = null;
        pending.complete(response);
        return;
      }
      if (expired) {
        response.statusCode = HttpStatus.badRequest;
      } else {
        response.add(List.filled(1000, request.uri.path.length));
      }
      response.close();
    });
  });
  tearDownAll(() => server.close(force: true));

  setUp(() async {
    root = Directory.systemTemp.createTempSync('kivilo-photo-cache-');
    PhotoCache.directory = () async => Directory('${root.path}/photos');
    PhotoCache.maxBytes = 200 * 1024 * 1024;
    requests.clear();
    expired = false;
    delayedResponse = null;
  });
  tearDown(() async {
    await PhotoCache.clear();
    final publicDir = await PhotoCache.publicDirectory();
    if (publicDir.existsSync()) publicDir.deleteSync(recursive: true);
    if (root.existsSync()) root.deleteSync(recursive: true);
  });

  String link(String path, String token) =>
      'http://${server.address.host}:${server.port}/storage/v1/object/sign/captures/$path?token=$token';

  String staticLink(String path) =>
      'http://${server.address.host}:${server.port}$path';

  test('a photo is downloaded once whatever token its link carries', () async {
    final first = await PhotoCache.bytes(link('room/a.webp', 'one'));
    final second = await PhotoCache.bytes(link('room/a.webp', 'two'));
    expect(second, first);
    expect(requests, hasLength(1));
    expect(
      StoredNetworkImage(link('room/a.webp', 'one')),
      StoredNetworkImage(link('room/a.webp', 'two')),
    );
    expect(
      StoredNetworkImage(link('room/a.webp', 'one')),
      isNot(StoredNetworkImage(link('room/b.webp', 'one'))),
    );
  });

  test('after a restart the saved photo opens from the phone, even on an expired link', () async {
    final saved = await PhotoCache.bytes(link('room/a.webp', 'one'));
    PaintingBinding.instance.imageCache.clear();
    expired = true;
    expect(await PhotoCache.bytes(link('room/a.webp', 'old')), saved);
    expect(requests, hasLength(1));
  });

  test('a failed download is not saved, so the next link retries', () async {
    expired = true;
    await expectLater(
      PhotoCache.bytes(link('room/a.webp', 'old')),
      throwsA(isA<NetworkImageLoadException>()),
    );
    expired = false;
    expect(await PhotoCache.bytes(link('room/a.webp', 'new')), hasLength(1000));
    expect(requests, hasLength(2));
  });

  test('the oldest photos go once the folder passes its limit', () async {
    PhotoCache.maxBytes = 2500;
    final folder = await PhotoCache.directory();
    await folder.create(recursive: true);
    final old = File('${folder.path}/old')..writeAsBytesSync(List.filled(2000, 0));
    old.setLastModifiedSync(DateTime(2026));
    await PhotoCache.bytes(link('room/a.webp', 'one'));
    expect(old.existsSync(), isFalse);
    expect(folder.listSync(), hasLength(1));
  });

  test('sign-out removes every saved photo', () async {
    await PhotoCache.bytes(link('room/a.webp', 'one'));
    await PhotoCache.clear();
    expect((await PhotoCache.directory()).existsSync(), isFalse);
  });

  test('simultaneous links for one photo share the download', () async {
    final pending = delayedResponse = Completer<HttpResponse>();
    final first = PhotoCache.bytes(link('room/a.webp', 'one'));
    final second = PhotoCache.bytes(link('room/a.webp', 'two'));
    final response = await pending.future;
    response.add([1, 2, 3]);
    await response.close();
    expect(await first, [1, 2, 3]);
    expect(await second, [1, 2, 3]);
    expect(requests, hasLength(1));
  });

  test('sign-out does not wait for or retain an unfinished download', () async {
    final url = link('room/a.webp', 'one');
    final oldImage = StoredNetworkImage(url);
    final pending = delayedResponse = Completer<HttpResponse>();
    final oldDownload = PhotoCache.bytes(url);
    final rejected = expectLater(oldDownload, throwsA(
      isA<ApiFailure>().having(ErrorReporter.isBug, 'is reported as a bug', false),
    ));
    final response = await pending.future;

    await PhotoCache.clear();
    expect(StoredNetworkImage(url), isNot(oldImage));
    expect((await PhotoCache.directory()).existsSync(), isFalse);

    // A new account's load must not join the old account's unfinished request.
    final current = await PhotoCache.bytes(link('room/a.webp', 'two'));
    response.add([1, 2, 3]);
    await response.close();
    await rejected;
    expect(await PhotoCache.bytes(url), current);
    expect(requests, hasLength(2));
  });

  test('later downloads enforce the limit within the same launch', () async {
    PhotoCache.maxBytes = 2500;
    await PhotoCache.bytes(link('room/a.webp', 'one'));
    final folder = await PhotoCache.directory();
    final oldest = folder.listSync().single as File;
    oldest.setLastModifiedSync(DateTime(2026));
    await PhotoCache.bytes(link('room/b.webp', 'one'));
    await PhotoCache.bytes(link('room/c.webp', 'one'));
    expect(oldest.existsSync(), isFalse);
    expect(folder.listSync(), hasLength(2));
  });

  test('public static tour, guide, and demo assets survive sign-out clear', () async {
    final welcomeUrl = staticLink('/onboarding/welcome-handover.jpg');
    final guideUrl = staticLink('/guides/handover-check-in-out-thumb.jpg');
    final demoUrl = staticLink('/marketing-demo/bedroom-after.jpg');
    final privateUrl = link('room/private.webp', 'one');

    final beforeClearImage = StoredNetworkImage(welcomeUrl);
    await Future.wait([
      PhotoCache.bytes(welcomeUrl),
      PhotoCache.bytes(guideUrl),
      PhotoCache.bytes(demoUrl),
      PhotoCache.bytes(privateUrl),
    ]);
    expect(requests, hasLength(4));

    await PhotoCache.clear();
    expect((await PhotoCache.directory()).existsSync(), isFalse);
    expect(StoredNetworkImage(welcomeUrl), beforeClearImage);

    // Public URLs hit disk immediately even when the server returns errors.
    expired = true;
    await PhotoCache.bytes(welcomeUrl);
    await PhotoCache.bytes(guideUrl);
    await PhotoCache.bytes(demoUrl);
    expect(requests, hasLength(4));
  });

  test('prefetch warms unique static URLs once and swallows failures', () async {
    final urls = [
      staticLink('/onboarding/welcome-handover.jpg'),
      staticLink('/onboarding/welcome-tenancy.jpg'),
      staticLink('/onboarding/welcome-handover.jpg'),
      staticLink('/guides/floor-plans-thumb.jpg'),
    ];
    await PhotoCache.prefetch(urls, maxConcurrent: 2);
    expect(requests, hasLength(3));

    expired = true;
    for (final url in urls) {
      await PhotoCache.bytes(url);
    }
    expect(requests, hasLength(3));

    // Failures during prefetch never throw into callers.
    await expectLater(
      PhotoCache.prefetch([staticLink('/guides/missing.jpg')]),
      completes,
    );
  });

  test(
    'write FileSystemException returns downloaded bytes without inflating _cachedBytes',
    () async {
      PhotoCache.maxBytes = 2500;
      final first = await PhotoCache.bytes(link('room/a.webp', 'one'));
      expect(first, hasLength(1000));
      expect(PhotoCache.debugCachedBytes, 1000);

      final folder = await PhotoCache.directory();
      final chmodDown = Process.runSync('chmod', ['0500', folder.path]);
      expect(chmodDown.exitCode, 0);
      addTearDown(() => Process.runSync('chmod', ['0700', folder.path]));

      final second = await PhotoCache.bytes(link('room/b.webp', 'one'));
      expect(second, hasLength(1000));
      expect(PhotoCache.debugCachedBytes, 1000);
      expect(folder.listSync(), hasLength(1));

      final chmodUp = Process.runSync('chmod', ['0700', folder.path]);
      expect(chmodUp.exitCode, 0);
      final third = await PhotoCache.bytes(link('room/c.webp', 'one'));
      expect(third, hasLength(1000));
      expect(PhotoCache.debugCachedBytes, 2000);
      expect(folder.listSync(), hasLength(2));
    },
  );
}
