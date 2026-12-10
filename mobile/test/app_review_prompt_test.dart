import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/report.dart';
import 'package:kivilo/screens/marketing_photos_screen.dart';
import 'package:kivilo/screens/report_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/app_review_prompt.dart';
import 'package:kivilo/services/kivilo_auth.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/saved_signature.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'report_test.dart' show reportJson;

class _MemoryCache extends ReadCache {
  final values = <String, Object?>{};

  @override
  Future<Object?> read(String key) async => values[key];

  @override
  Future<Object?> readForOwner(String owner, String key) async => values[key];

  @override
  Future<bool> write(String key, Object? value) async {
    values[key] = value;
    return true;
  }

  @override
  Future<bool> writeForOwner(String owner, String key, Object? value) async {
    values[key] = value;
    return true;
  }

  @override
  Future<void> remove(String key) async {
    values.remove(key);
  }
}

class _ReportSigningApi extends Api {
  _ReportSigningApi({required this.nextStatus})
    : super(attachAuth: false, cache: _MemoryCache());

  final String nextStatus;
  String currentStatus = 'AWAITING_SIGNATURE';
  String? currentSignAs = 'LANDLORD';
  int signCalls = 0;

  @override
  Future<SignedReport> report(String inspectionId) async =>
      SignedReport.fromJson(
        reportJson(status: currentStatus, signAs: currentSignAs),
      );

  @override
  Future<void> signOwnReport(
    String inspectionId,
    String imageData, {
    int round = 0,
  }) async {
    signCalls += 1;
    currentStatus = nextStatus;
    currentSignAs = nextStatus == 'COMPLETED' ? null : 'LANDLORD';
  }
}

class _StagingBatchApi extends Api {
  _StagingBatchApi({required List<MarketingStagingJob> initialJobs})
    : _jobs = initialJobs,
      super(attachAuth: false, cache: _MemoryCache());

  List<MarketingStagingJob> _jobs;
  int assetsCalls = 0;

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'agent-1',
    name: 'Agent One',
    roles: ['AGENT'],
    country: 'SG',
  );

  @override
  Future<MarketingWorkspace> marketingAssets(String propertyId) async {
    assetsCalls += 1;
    return MarketingWorkspace(
      propertyId: propertyId,
      propertyAddress: '12 Marina Way #18-04',
      country: 'SG',
      stagingEnabled: true,
      assets: const [
        MarketingAsset(
          id: 'orig-1',
          propertyId: 'prop-1',
          roomLabel: 'Living room',
          variant: 'ORIGINAL',
          mimeType: 'image/jpeg',
          sortOrder: 0,
          createdAt: '2026-12-09T00:00:00Z',
          url: 'mem://orig',
          posterUrl: 'mem://orig',
        ),
      ],
      stagingJobs: _jobs,
    );
  }
}

final Uint8List _oneByOnePng = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory tempDir;

  setUpAll(() async {
    FlutterSecureStorage.setMockInitialValues({
      'kivilo.session.v2': jsonEncode({
        'accessToken': 'token-a',
        'refreshToken': 'refresh-a',
        'expiresAt': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
        'user': {'id': 'user-a', 'email': 'landlord@kivilo.test'},
      }),
    });
    PackageInfo.setMockInitialValues(
      appName: 'Kivilo',
      packageName: 'one.kivilo.kivilo',
      version: '1.0.3',
      buildNumber: '36',
      buildSignature: '',
    );
    await KiviloAuth.instance.initialize();
  });

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('kivilo_review_prompt_');
  });

  tearDown(() async {
    AppReviewPrompt.resetForTesting();
    debugDefaultTargetPlatformOverride = null;
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  group('AppReviewPrompt service', () {
    test('triggers once, persists cooldown, respects 60 days, and retries after', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      var currentTime = DateTime.utc(2026, 12, 10, 12, 0);
      var promptCalls = 0;

      AppReviewPrompt.configureForTesting(
        isAvailable: () async => true,
        requestReview: () async {
          promptCalls += 1;
        },
        now: () => currentTime,
        supportDir: () async => tempDir,
      );

      await AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.signedReport);
      expect(promptCalls, 1);

      final file = File('${tempDir.path}/review_prompt_v1.json');
      expect(await file.exists(), isTrue);
      final saved = jsonDecode(await file.readAsString()) as Map<String, dynamic>;
      expect(saved['lastPromptedAt'], currentTime.toIso8601String());
      expect(saved['lastTrigger'], 'signedReport');

      // 59 days 23 hours later: skipped by 60-day cooldown.
      currentTime = currentTime.add(const Duration(days: 59, hours: 23));
      await AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.stagingBatch);
      expect(promptCalls, 1);

      // Exactly 60 days from initial prompt: triggers again.
      currentTime = currentTime.add(const Duration(hours: 1));
      await AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.stagingBatch);
      expect(promptCalls, 2);
      final updated =
          jsonDecode(await file.readAsString()) as Map<String, dynamic>;
      expect(updated['lastTrigger'], 'stagingBatch');
    });

    test('does not consume cooldown when isAvailable returns false', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      var available = false;
      var promptCalls = 0;

      AppReviewPrompt.configureForTesting(
        isAvailable: () async => available,
        requestReview: () async {
          promptCalls += 1;
        },
        now: () => DateTime.utc(2026, 12, 10, 12, 0),
        supportDir: () async => tempDir,
      );

      await AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.signedReport);
      expect(promptCalls, 0);
      expect(
        await File('${tempDir.path}/review_prompt_v1.json').exists(),
        isFalse,
      );

      available = true;
      await AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.signedReport);
      expect(promptCalls, 1);
      expect(
        await File('${tempDir.path}/review_prompt_v1.json').exists(),
        isTrue,
      );
    });

    test('swallows platform errors cleanly', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      var availabilityChecks = 0;

      AppReviewPrompt.configureForTesting(
        isAvailable: () async {
          availabilityChecks += 1;
          return true;
        },
        requestReview: () async => throw StateError('StoreKit unavailable'),
        now: () => DateTime.utc(2026, 12, 10, 12, 0),
        supportDir: () async => tempDir,
      );

      await expectLater(
        AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.stagingBatch),
        completes,
      );
      expect(availabilityChecks, 1);
    });

    test('returns silently on unsupported desktop platforms', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.macOS;
      var availabilityChecks = 0;

      AppReviewPrompt.configureForTesting(
        isAvailable: () async {
          availabilityChecks += 1;
          return true;
        },
        requestReview: () async {},
        supportDir: () async => tempDir,
      );

      await AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.signedReport);
      expect(availabilityChecks, 0);
      expect(
        await File('${tempDir.path}/review_prompt_v1.json').exists(),
        isFalse,
      );
    });
  });

  group('AppReviewPrompt widget triggers', () {
    testWidgets(
      'ReportScreen prompts only when post-sign status is COMPLETED',
      (tester) async {
        debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
        try {
          var promptCalls = 0;
          AppReviewPrompt.configureForTesting(
            isAvailable: () async => true,
            requestReview: () async {
              promptCalls += 1;
            },
            now: () => DateTime.utc(2026, 12, 10, 12, 0),
            supportDir: () async => tempDir,
          );

          Future<void> signReportWithStatus(String nextStatus) async {
            await const SavedSignature('user-a').forget();
            final api = _ReportSigningApi(nextStatus: nextStatus);
            await tester.pumpWidget(
              MaterialApp(
                theme: buildKiviloTheme(),
                home: ReportScreen(id: 'inspection-1', api: api),
              ),
            );
            await tester.pumpAndSettle();

            await tester.tap(find.text('Sign as landlord'));
            await tester.pumpAndSettle();

            final padFinder = find.byWidgetPredicate(
              (widget) =>
                  widget is RawGestureDetector &&
                  widget.gestures.containsKey(EagerGestureRecognizer),
            );
            final bounds = tester.getRect(padFinder);
            await tester.dragFrom(
              bounds.center - const Offset(20, 45),
              const Offset(40, 90),
            );
            await tester.pump();
            await tester.tap(find.text('Confirm signature'));

            for (var i = 0; api.signCalls == 0 && i < 100; i++) {
              await tester.runAsync(
                () => Future<void>.delayed(const Duration(milliseconds: 10)),
              );
              await tester.pump();
            }
            expect(api.signCalls, 1);
            await tester.runAsync(
              () => Future<void>.delayed(const Duration(milliseconds: 30)),
            );
            await tester.pump(const Duration(milliseconds: 300));
            await tester.pump(const Duration(milliseconds: 300));
            // Unmount route cleanly before starting next sub-case.
            await tester.pumpWidget(const SizedBox.shrink());
            await tester.pump();
          }

          // Only one party signed -> stays AWAITING_SIGNATURE -> no prompt.
          await signReportWithStatus('AWAITING_SIGNATURE');
          expect(promptCalls, 0);

          // Countersignature completes report -> prompts once.
          await signReportWithStatus('COMPLETED');
          expect(promptCalls, 1);
        } finally {
          debugDefaultTargetPlatformOverride = null;
        }
      },
    );

    testWidgets(
      'MarketingPhotosScreen prompts only on watched active to clean completed transition',
      (tester) async {
        debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
        try {
          final png = _oneByOnePng;
          var promptCalls = 0;

          Future<void> pumpStudio(_StagingBatchApi api, String keyName) async {
            await tester.pumpWidget(
              MaterialApp(
                theme: buildKiviloTheme(),
                home: MarketingPhotosScreen(
                  key: ValueKey(keyName),
                  propertyId: 'prop-1',
                  propertyAddress: '12 Marina Way #18-04',
                  api: api,
                  imageProviderBuilder: (_) => MemoryImage(png),
                  bytesLoader: (_) async => png,
                ),
              ),
            );
            await tester.pump();
            await tester.runAsync(
              () => Future<void>.delayed(const Duration(milliseconds: 50)),
            );
            await tester.pump(const Duration(milliseconds: 100));
            await tester.pump(const Duration(milliseconds: 100));
          }

          // 1. Cold load with already-completed batch -> never triggers.
          AppReviewPrompt.configureForTesting(
            isAvailable: () async => true,
            requestReview: () async {
              promptCalls += 1;
            },
            now: () => DateTime.utc(2026, 12, 10, 12, 0),
            supportDir: () async => tempDir,
          );
          final coldCompletedApi = _StagingBatchApi(
            initialJobs: const [
              MarketingStagingJob(
                id: 'job-cold-1',
                batchId: 'batch-cold',
                sourceAssetId: 'orig-1',
                style: 'MODERN_CONDO',
                qualityTier: 'STANDARD',
                creditsCost: 1,
                status: 'COMPLETED',
                createdAt: '2026-12-10T00:00:00Z',
              ),
            ],
          );
          await pumpStudio(coldCompletedApi, 'cold');
          expect(promptCalls, 0);

          // 2. Watched active batch ending with a failure -> never triggers.
          final failingApi = _StagingBatchApi(
            initialJobs: const [
              MarketingStagingJob(
                id: 'job-fail-1',
                batchId: 'batch-fail',
                sourceAssetId: 'orig-1',
                style: 'MODERN_CONDO',
                qualityTier: 'STANDARD',
                creditsCost: 1,
                status: 'PROCESSING',
                createdAt: '2026-12-10T01:00:00Z',
              ),
              MarketingStagingJob(
                id: 'job-fail-2',
                batchId: 'batch-fail',
                sourceAssetId: 'orig-2',
                style: 'MODERN_CONDO',
                qualityTier: 'STANDARD',
                creditsCost: 1,
                status: 'PROCESSING',
                createdAt: '2026-12-10T01:00:00Z',
              ),
            ],
          );
          await pumpStudio(failingApi, 'failing');
          failingApi._jobs = const [
            MarketingStagingJob(
              id: 'job-fail-1',
              batchId: 'batch-fail',
              sourceAssetId: 'orig-1',
              style: 'MODERN_CONDO',
              qualityTier: 'STANDARD',
              creditsCost: 1,
              status: 'COMPLETED',
              createdAt: '2026-12-10T01:00:00Z',
            ),
            MarketingStagingJob(
              id: 'job-fail-2',
              batchId: 'batch-fail',
              sourceAssetId: 'orig-2',
              style: 'MODERN_CONDO',
              qualityTier: 'STANDARD',
              creditsCost: 1,
              status: 'FAILED',
              errorMessage: 'Provider timeout',
              createdAt: '2026-12-10T01:00:00Z',
            ),
          ];
          await tester.pump(const Duration(seconds: 3));
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 50)),
          );
          await tester.pump(const Duration(milliseconds: 100));
          await tester.pump(const Duration(milliseconds: 100));
          expect(promptCalls, 0);
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump();

          // 3. Watched active batch finishing cleanly -> triggers once.
          final cleanApi = _StagingBatchApi(
            initialJobs: const [
              MarketingStagingJob(
                id: 'job-clean-1',
                batchId: 'batch-clean',
                sourceAssetId: 'orig-1',
                style: 'MODERN_CONDO',
                qualityTier: 'STANDARD',
                creditsCost: 1,
                status: 'PROCESSING',
                createdAt: '2026-12-10T02:00:00Z',
              ),
            ],
          );
          await pumpStudio(cleanApi, 'clean');
          cleanApi._jobs = const [
            MarketingStagingJob(
              id: 'job-clean-1',
              batchId: 'batch-clean',
              sourceAssetId: 'orig-1',
              style: 'MODERN_CONDO',
              qualityTier: 'STANDARD',
              creditsCost: 1,
              status: 'COMPLETED',
              createdAt: '2026-12-10T02:00:00Z',
            ),
          ];
          await tester.pump(const Duration(seconds: 3));
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 50)),
          );
          await tester.pump(const Duration(milliseconds: 100));
          await tester.pump(const Duration(milliseconds: 100));
          expect(promptCalls, 1);
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump();
        } finally {
          debugDefaultTargetPlatformOverride = null;
        }
      },
    );
  });
}
