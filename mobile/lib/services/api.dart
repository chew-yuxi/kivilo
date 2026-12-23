import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';

import 'kivilo_auth.dart';

import '../l10n/l10n.dart';
import '../config.dart';
import '../models/addenda.dart';
import '../models/agency.dart';
import '../models/agreement_extract.dart';
import '../models/billing.dart';
import '../models/cdd.dart';
import '../models/cea.dart';
import '../models/floor_plan.dart';
import '../models/property_history.dart';
import '../models/property_work.dart';
import '../models/property_settings.dart';
import '../models/handover.dart';
import '../models/home_tasks.dart';
import '../models/inspection.dart';
import '../models/support.dart';
import '../models/listing.dart';
import '../models/maintenance.dart';
import '../models/marketing_asset.dart';
import '../models/referral_summary.dart';
import '../models/report.dart';
import '../models/renewal.dart';
import '../models/tenancy_access.dart';
import '../models/supporting_documents.dart';
import 'api_failure.dart';
import 'read_cache.dart';

export 'api_failure.dart';

/// Every mutation delegates to the web app's authorized action through /api/v1.
class Api {
  Api({Dio? dio, ReadCache? cache, bool attachAuth = true})
    : _dio =
          dio ??
          Dio(
            BaseOptions(
              baseUrl: Config.apiBase,
              connectTimeout: const Duration(seconds: 15),
              sendTimeout: const Duration(seconds: 30),
              receiveTimeout: const Duration(seconds: 30),
            ),
          ),
      _cache = cache ?? ReadCache() {
    if (!attachAuth) return;
    _dio.options.extra['currentOwnerId'] = () =>
        KiviloAuth.instance.currentUser?.id;
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final currentOwner = KiviloAuth.instance.currentUser?.id;
          final expected = options.extra['expectedOwnerId'] as String?;
          if (expected != null && currentOwner != expected) {
            return handler.reject(
              DioException(
                requestOptions: options,
                response: Response(requestOptions: options, statusCode: 401),
                error: ApiFailure(
                  t.accountChangedPage,
                  401,
                ),
              ),
            );
          }
          if (!options.extra.containsKey('expectedOwnerId') &&
              !options.extra.containsKey('ownerAtStart')) {
            options.extra['ownerAtStart'] = currentOwner;
          }
          final token = KiviloAuth.instance.currentSession?.accessToken;
          if (token != null) {
            options.headers['Authorization'] = 'Bearer $token';
          } else {
            options.headers.remove('Authorization');
          }
          handler.next(options);
        },
        onResponse: (response, handler) {
          final expected =
              response.requestOptions.extra['expectedOwnerId'] as String?;
          if (expected != null &&
              KiviloAuth.instance.currentUser?.id != expected) {
            return handler.reject(
              DioException(
                requestOptions: response.requestOptions,
                response: Response(
                  requestOptions: response.requestOptions,
                  statusCode: 401,
                ),
                error: ApiFailure(
                  t.accountChangedPage,
                  401,
                ),
              ),
            );
          }
          handler.next(response);
        },
        onError: (error, handler) async {
          final expected =
              error.requestOptions.extra['expectedOwnerId'] as String?;
          final ownerAtStart =
              error.requestOptions.extra['ownerAtStart'] as String?;
          final ownerNow = KiviloAuth.instance.currentUser?.id;
          if (expected != null && ownerNow != expected) {
            return handler.next(error);
          }
          if (expected == null &&
              error.requestOptions.extra.containsKey('ownerAtStart') &&
              ownerNow != ownerAtStart) {
            return handler.next(error);
          }
          if (error.response?.statusCode == 401 &&
              error.requestOptions.extra['retried'] != true) {
            try {
              final sentAuth =
                  error.requestOptions.headers['Authorization'] as String?;
              final currentToken =
                  KiviloAuth.instance.currentSession?.accessToken;
              if (currentToken != null &&
                  sentAuth != null &&
                  sentAuth != 'Bearer $currentToken') {
                final options = error.requestOptions..extra['retried'] = true;
                return handler.resolve(await _dio.fetch(options));
              }
              final refreshed = await KiviloAuth.instance.refreshSession();
              final ownerAfter = KiviloAuth.instance.currentUser?.id;
              if (refreshed == null ||
                  (expected != null && ownerAfter != expected) ||
                  (expected == null &&
                      error.requestOptions.extra.containsKey('ownerAtStart') &&
                      ownerAfter != ownerAtStart)) {
                return handler.next(error);
              }
              final options = error.requestOptions..extra['retried'] = true;
              return handler.resolve(await _dio.fetch(options));
            } catch (refreshError) {
              debugPrint('Session refresh failed: $refreshError');
              return handler.next(error);
            }
          }
          handler.next(error);
        },
      ),
    );
  }

  final Dio _dio;
  final ReadCache _cache;
  final Map<(String?, String), Object?> _retainedViews = {};
  bool offlineCopy = false;
  Dio get dio => _dio;
  String? get currentOwnerId => _cache.ownerId;

  /// The last typed value shown by this [Api] instance. Disk copies cover restarts;
  /// this covers recreating a route or tab during the current signed-in session.
  T? retainedView<T>(String key) {
    final retainedKey = (_cache.ownerId, key);
    if (!_retainedViews.containsKey(retainedKey)) return null;
    final value = _retainedViews[retainedKey];
    return value is T ? value : null;
  }

  void retainView<T>(String key, T value) {
    _retainedViews[(_cache.ownerId, key)] = value;
  }

  void forgetRetainedView(String key) {
    _retainedViews.remove((_cache.ownerId, key));
  }

  Future<T> _call<T>(Future<T> Function() request) async {
    // The saved-copy pass of [load] reads the phone only; it never writes or sends.
    if (_savedOnly) throw const _NothingSaved();
    try {
      return await request();
    } on DioException catch (error) {
      throw ApiFailure.fromDio(error);
    }
  }

  Future<Response<T>> _get<T>(
    String route, {
    Map<String, dynamic>? queryParameters,
    String? expectedOwnerId,
  }) {
    if (_savedOnly) throw const _NothingSaved();
    final cancel = CancelToken();
    // A connected radio can silently drop every packet. Bound the whole read
    // (including session refresh), then cancel it so cached capture screens can
    // open. Mutations and long-running AI requests keep their own semantics.
    return _call(
      () => _dio
          .get<T>(
            route,
            queryParameters: queryParameters,
            cancelToken: cancel,
            options: Options(extra: {'expectedOwnerId': ?expectedOwnerId}),
          )
          .timeout(
            const Duration(seconds: 8),
            onTimeout: () {
              cancel.cancel('Read deadline exceeded');
              throw ApiFailure(
                t.noResponse,
                null,
              );
            },
          ),
    );
  }

  void _checkOwner(String? owner) {
    if (_cache.ownerId != owner) {
      throw ApiFailure(t.accountChangedPage, 401);
    }
  }

  Future<Object> _read(
    String route,
    String cacheKey, {
    String? expectedOwnerId,
  }) async {
    final owner = _cache.ownerId;
    if (_savedOnly) {
      final saved = owner == null
          ? null
          : await _cache.readForOwner(owner, cacheKey);
      _checkOwner(owner);
      if (saved == null) throw const _NothingSaved();
      return saved;
    }
    final Response<Object> response;
    try {
      response = await _get<Object>(
        route,
        expectedOwnerId: expectedOwnerId ?? owner,
      );
    } on ApiFailure catch (error) {
      if (error.statusCode != null) {
        // The server refused this account: never show its saved copy again. Only
        // for the same account; a switch mid-request is not a refusal of anyone.
        if (owner != null &&
            _cache.ownerId == owner &&
            const {401, 403, 404}.contains(error.statusCode)) {
          await _cache.deleteForOwner(owner, cacheKey);
        }
        rethrow;
      }
      _checkOwner(owner);
      final cached = owner == null
          ? null
          : await _cache.readForOwner(owner, cacheKey);
      _checkOwner(owner);
      if (cached == null) rethrow;
      offlineCopy = true;
      return cached;
    }
    _checkOwner(owner);
    if (owner != null) {
      await _cache.writeForOwner(owner, cacheKey, response.data);
    }
    _checkOwner(owner);
    offlineCopy = false;
    return response.data!;
  }

  String? _rememberedWorkspace;
  String? _rememberedWorkspaceOwner;

  String? get rememberedWorkspace =>
      _rememberedWorkspaceOwner == _cache.ownerId ? _rememberedWorkspace : null;

  void rememberWorkspace(String? value) {
    _rememberedWorkspaceOwner = _cache.ownerId;
    _rememberedWorkspace = value;
  }

  /// True during [load]'s saved-copy pass. Callers and test doubles can check
  /// this so saved-copy reads do not overwrite fresh-only view state or caches.
  bool get readingSavedCopy => _savedOnly;

  /// Loads a screen's data the way [fetch] does, but first runs [fetch] against the
  /// copies already saved on this phone, so a screen opens with what it showed last
  /// time and the server's answer replaces it a moment later. Anything [fetch] would
  /// send or write is refused during that first pass, and a refusal from the server
  /// deletes the saved copy, so lost access never keeps showing old data.
  Loading<T> load<T>(
    Future<T> Function() fetch, {
    bool savedFirst = true,
    String? retainKey,
    bool writeRetained = true,
  }) {
    // Starts now, not when a screen subscribes: [Loading.fresh] must complete for
    // callers such as pull-to-refresh even before the next frame listens.
    final loading = Loading<T>._();
    final owner = _cache.ownerId;
    var retained = false;
    if (retainKey != null) {
      final key = (owner, retainKey);
      final value = _retainedViews[key];
      if (_retainedViews.containsKey(key) && value is T) {
        loading._add(value);
        retained = true;
      }
    }
    unawaited(() async {
      // The typed in-memory value is newer than the serialized phone copy and is
      // available before the first frame. This is what keeps a route or tab the user
      // just left from flashing a loading screen when it is created again.
      if (savedFirst && !retained) {
        try {
          final saved = await runZoned(
            fetch,
            zoneValues: {_savedOnlyKey: true},
          );
          if (saved != null) loading._add(saved);
        } catch (_) {
          // Nothing saved yet, or a copy from an older app that no longer reads:
          // there is simply no instant view, and the server's answer follows.
        }
      }
      try {
        final fresh = await fetch();
        if (writeRetained && retainKey != null && _cache.ownerId == owner) {
          _retainedViews[(owner, retainKey)] = fresh;
        }
        loading._complete(fresh);
      } catch (error, stack) {
        if (retainKey != null &&
            error is ApiFailure &&
            _cache.ownerId == owner &&
            const {401, 403, 404}.contains(error.statusCode)) {
          _retainedViews.remove((owner, retainKey));
        }
        loading._fail(error, stack);
      }
    }());
    return loading;
  }

  Future<List<InspectionSummary>> inspections() async {
    final data = await _read('/api/v1/inspections', 'inspections');
    return (data as List<dynamic>)
        .map((json) => InspectionSummary.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  Future<List<InspectionSummary>> inspectionWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
  }) async {
    final route = Uri(
      path: '/api/v1/inspections',
      queryParameters: {
        'agencyId': ?agencyId,
        if (personal) 'personal': 'true',
        'assigneeId': ?assigneeId,
      },
    ).toString();
    final data = await _read(route, route);
    return (data as List<dynamic>)
        .map(
          (value) => InspectionSummary.fromJson(value as Map<String, dynamic>),
        )
        .toList();
  }

  /// One row per property for the Properties tab. [state] is `active`, `archived`
  /// or `trash`.
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async {
    final route = Uri(
      path: '/api/v1/property-work',
      queryParameters: {
        'agencyId': ?agencyId,
        if (personal) 'personal': 'true',
        'assigneeId': ?assigneeId,
        if (state != 'active') 'state': state,
      },
    ).toString();
    final data = await _read(route, route);
    return (data as List<dynamic>)
        .map(
          (value) => PropertyWorkItem.fromJson(value as Map<String, dynamic>),
        )
        .toList();
  }

  Future<PropertyOverview> propertyOverview(String id) async {
    final data = await _read(
      '/api/v1/properties/$id/overview',
      'property-overview:$id',
    );
    return PropertyOverview.fromJson(data as Map<String, dynamic>);
  }

  Future<MarketingWorkspace> marketingAssets(String propertyId) async {
    final data = await _read(
      '/api/v1/properties/$propertyId/marketing',
      'property-marketing:$propertyId',
    );
    return MarketingWorkspace.fromJson(data as Map<String, dynamic>);
  }

  Future<MarketingUploadTarget> requestMarketingUpload(
    String propertyId, {
    required String mimeType,
    String? roomLabel,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/marketing/upload-url',
      data: {'mimeType': mimeType, 'roomLabel': ?roomLabel},
    );
    return MarketingUploadTarget.fromJson(response.data!);
  });

  Dio _signedUrlClient() => Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 15),
      sendTimeout: const Duration(seconds: 60),
      receiveTimeout: const Duration(seconds: 60),
    ),
  );

  Future<void> uploadBytesToSignedUrl(
    String signedUrl,
    Uint8List bytes,
    String mimeType,
  ) => _call(() async {
    final client = _signedUrlClient();
    try {
      await client.put<void>(
        signedUrl,
        data: bytes,
        options: Options(
          headers: {
            'content-type': mimeType,
            'content-length': bytes.length,
          },
        ),
      );
    } finally {
      client.close(force: true);
    }
  });

  Future<MarketingAsset> registerMarketingAsset(
    String propertyId, {
    required String assetId,
    required String storagePath,
    required String mimeType,
    required String roomLabel,
    int? sortOrder,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/marketing',
      data: {
        'assetId': assetId,
        'storagePath': storagePath,
        'mimeType': mimeType,
        'roomLabel': roomLabel,
        'sortOrder': ?sortOrder,
      },
    );
    return MarketingAsset.fromJson(response.data!);
  });

  Future<MarketingAsset> enhanceMarketingAsset(
    String propertyId,
    String assetId,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/marketing/$assetId/enhance',
      data: const <String, dynamic>{},
      options: Options(receiveTimeout: const Duration(seconds: 75)),
    );
    return MarketingAsset.fromJson(response.data!);
  });

  Future<MarketingAsset> stageMarketingAsset(
    String propertyId,
    String assetId, {
    required String style,
    String quality = 'STANDARD',
    String? adjustmentNote,
    double? focusX,
    double? focusY,
  }) => _call(() async {
    final trimmedNote = adjustmentNote?.trim();
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/marketing/$assetId/stage',
      data: {
        'style': style,
        'quality': quality,
        if (trimmedNote != null && trimmedNote.isNotEmpty)
          'adjustmentNote': trimmedNote,
        if (focusX != null && focusY != null)
          'focusPoint': {'x': focusX, 'y': focusY},
      },
      options: Options(receiveTimeout: const Duration(seconds: 130)),
    );
    return MarketingAsset.fromJson(response.data!);
  });

  Future<MarketingStagingBatchResult> stageMarketingBatch(
    String propertyId, {
    List<String> assetIds = const [],
    String? style,
    List<BatchStagingItem>? items,
    String quality = 'STANDARD',
  }) => _call(() async {
    final data = items != null
        ? <String, dynamic>{
            'items': [for (final item in items) item.toJson()],
            'quality': quality,
          }
        : <String, dynamic>{
            'assetIds': assetIds,
            'style': style,
            'quality': quality,
          };
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/marketing/stage-batch',
      data: data,
      options: Options(receiveTimeout: const Duration(seconds: 130)),
    );
    return MarketingStagingBatchResult.fromJson(response.data!);
  });

  Future<void> deleteMarketingAsset(String propertyId, String assetId) =>
      _call(() async {
        await _dio.delete<void>(
          '/api/v1/properties/$propertyId/marketing/$assetId',
        );
      });

  Future<void> deleteMarketingCampaign(String propertyId) => _call(() async {
    await _dio.delete<void>('/api/v1/properties/$propertyId/marketing');
    forgetRetainedView('marketing:$propertyId');
    _retainedViews.removeWhere(
      (k, _) => k.$1 == _cache.ownerId && k.$2.startsWith('studio:'),
    );
  });

  Future<MarketingAsset> updateMarketingAsset(
    String propertyId,
    String assetId, {
    String? roomLabel,
    int? sortOrder,
  }) => _call(() async {
    final response = await _dio.patch<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/marketing/$assetId',
      data: {
        'roomLabel': ?roomLabel,
        'sortOrder': ?sortOrder,
      },
    );
    return MarketingAsset.fromJson(response.data!);
  });

  Future<RoomDetection> detectMarketingRoom(
    String propertyId,
    String assetId,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/marketing/$assetId/detect-room',
      data: const <String, dynamic>{},
      options: Options(receiveTimeout: const Duration(seconds: 75)),
    );
    return RoomDetection.fromJson(response.data!);
  });

  Future<List<RenewalReminder>> renewals() async {
    final data = await _read('/api/v1/renewals', 'renewals');
    return (data as List<dynamic>)
        .map((json) => RenewalReminder.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  Future<List<RenewalReminder>> renewalWork({
    String? agencyId,
    bool personal = false,
  }) async {
    final route = Uri(
      path: '/api/v1/renewals',
      queryParameters: {
        'agencyId': ?agencyId,
        if (personal) 'personal': 'true',
      },
    ).toString();
    final data = await _read(route, route);
    return (data as List<dynamic>)
        .map((json) => RenewalReminder.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  Future<Map<String, dynamic>> renewal(String tenancyId) async =>
      (await _get<Map<String, dynamic>>('/api/v1/renewals/$tenancyId')).data!;

  Future<void> respondToRenewal(String tenancyId, String choice) =>
      _call(() async {
        await _dio.patch<Object>(
          '/api/v1/renewals/$tenancyId',
          data: {'choice': choice},
        );
      });

  Future<String> createRenewal(String tenancyId, Map<String, dynamic> data) =>
      _call(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/api/v1/renewals/$tenancyId',
          data: data,
        );
        final payload = response.data!;
        return (payload['id'] ?? payload['tenancyId']) as String;
      });

  Future<RenewalCreateResult> createRenewalWithMode(
    String tenancyId,
    Map<String, dynamic> data, {
    String mode = 'CHECK_IN',
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/renewals/$tenancyId',
      data: {...data, 'mode': mode},
    );
    final payload = response.data!;
    if (payload.containsKey('tenancyId')) {
      return RenewalCreateResult(
        tenancyId: payload['tenancyId'] as String,
        inspectionId: payload['inspectionId'] as String?,
      );
    }
    return RenewalCreateResult(
      tenancyId: tenancyId,
      inspectionId: payload['id'] as String?,
    );
  });

  // Singapore CEA Compliance Pack (Packs 1, 2, and 3). Read with `_get` so masked IDs
  // and statutory particulars are never persisted into offline disk caches.
  Future<TenancyCeaPack> tenancyCeaPack(String tenancyId) async {
    final data =
        (await _get<Map<String, dynamic>>('/api/v1/tenancies/$tenancyId/cea'))
            .data!;
    return TenancyCeaPack.fromJson(data);
  }

  Future<CeaAgencyAgreement> createCeaAgreement(
    String tenancyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/cea/agreements',
      data: body,
    );
    return CeaAgencyAgreement.fromJson(
      (response.data!['agreement'] as Map).cast<String, dynamic>(),
    );
  });

  Future<CeaAgencyAgreement> ceaAgreement(String id) async {
    final data =
        (await _get<Map<String, dynamic>>('/api/v1/cea/agreements/$id')).data!;
    return CeaAgencyAgreement.fromJson(
      (data['agreement'] as Map).cast<String, dynamic>(),
    );
  }

  Future<CeaAgencyAgreement> updateCeaAgreement(
    String id,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.patch<Map<String, dynamic>>(
      '/api/v1/cea/agreements/$id',
      data: body,
    );
    return CeaAgencyAgreement.fromJson(
      (response.data!['agreement'] as Map).cast<String, dynamic>(),
    );
  });

  Future<({CeaAgencyAgreement agreement, List<CeaSigningLink> signingLinks})>
  sendCeaAgreement(String id) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/cea/agreements/$id/send',
    );
    final data = response.data!;
    return (
      agreement: CeaAgencyAgreement.fromJson(
        (data['agreement'] as Map).cast<String, dynamic>(),
      ),
      signingLinks: [
        for (final raw in (data['signingLinks'] as List?) ?? const [])
          CeaSigningLink.fromJson((raw as Map).cast<String, dynamic>()),
      ],
    );
  });

  Future<CeaAgencyAgreement> signCeaAgreement(
    String id,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/cea/agreements/$id/sign',
      data: body,
    );
    return CeaAgencyAgreement.fromJson(
      (response.data!['agreement'] as Map).cast<String, dynamic>(),
    );
  });

  Future<CeaPdfLink> ceaAgreementPdfUrl(String id) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/cea/agreements/$id/pdf',
    );
    return CeaPdfLink.fromJson(response.data!);
  });

  Future<CeaRentalChecklist?> ceaChecklist(String tenancyId) async {
    final data =
        (await _get<Map<String, dynamic>>(
          '/api/v1/tenancies/$tenancyId/cea/checklist',
        )).data!;
    final raw = (data['checklist'] as Map?)?.cast<String, dynamic>();
    return raw == null ? null : CeaRentalChecklist.fromJson(raw);
  }

  Future<CeaRentalChecklist> saveCeaChecklist(
    String tenancyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.put<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/cea/checklist',
      data: body,
    );
    return CeaRentalChecklist.fromJson(
      (response.data!['checklist'] as Map).cast<String, dynamic>(),
    );
  });

  Future<CeaChecklistEvidenceUploadTarget> ceaChecklistEvidenceUploadUrl(
    String tenancyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/cea/checklist/evidence-url',
      data: body,
    );
    return CeaChecklistEvidenceUploadTarget.fromJson(response.data!);
  });

  Future<CeaRentalChecklist> registerCeaChecklistEvidence(
    String tenancyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/cea/checklist/evidence',
      data: body,
    );
    return CeaRentalChecklist.fromJson(
      (response.data!['checklist'] as Map).cast<String, dynamic>(),
    );
  });

  Future<CeaRentalChecklist> deleteCeaChecklistEvidence(
    String tenancyId,
    String evidenceId,
  ) => _call(() async {
    final response = await _dio.delete<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/cea/checklist/evidence',
      data: {'evidenceId': evidenceId},
    );
    return CeaRentalChecklist.fromJson(
      (response.data!['checklist'] as Map).cast<String, dynamic>(),
    );
  });

  Future<({CeaRentalChecklist checklist, List<CeaSigningLink> signingLinks})>
  signCeaChecklist(String tenancyId, Map<String, dynamic> body) =>
      _call(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/api/v1/tenancies/$tenancyId/cea/checklist/sign',
          data: body,
        );
        final data = response.data!;
        return (
          checklist: CeaRentalChecklist.fromJson(
            (data['checklist'] as Map).cast<String, dynamic>(),
          ),
          signingLinks: [
            for (final raw in (data['signingLinks'] as List?) ?? const [])
              CeaSigningLink.fromJson((raw as Map).cast<String, dynamic>()),
          ],
        );
      });

  Future<CeaPdfLink> ceaChecklistPdfUrl(String tenancyId) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/cea/checklist/pdf',
    );
    return CeaPdfLink.fromJson(response.data!);
  });

  Future<Map<String, dynamic>> approveCddCase(
    String id, {
    bool approved = true,
    String? designation,
    bool alignsWithResRecommendation = true,
    String? reason,
    int? expectedAssessmentRevision,
    int? expectedSubmissionSeq,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/cdd/$id/approve',
      data: {
        'approved': approved,
        'designation': ?designation,
        'alignsWithResRecommendation': alignsWithResRecommendation,
        'reason': ?reason,
        'expectedAssessmentRevision': ?expectedAssessmentRevision,
        'expectedSubmissionSeq': ?expectedSubmissionSeq,
      },
    );
    return response.data!;
  });

  // Due diligence (plans/compliance-pack.md). Read with `_get`, never `_read`: clients'
  // names, addresses and masked IDs are not kept in this phone's saved copies.
  Future<CddCaseList> cddCases() async {
    final data = (await _get<Map<String, dynamic>>('/api/v1/cdd')).data!;
    return CddCaseList(
      cases: [
        for (final json in data['cases'] as List<dynamic>)
          CddCaseSummary.fromJson(json as Map<String, dynamic>),
      ],
      freeChecksLeft: data['freeChecksLeft'] as int?,
    );
  }

  Future<CddCase> cddCase(String id) async =>
      CddCase.fromJson((await _get<Map<String, dynamic>>('/api/v1/cdd/$id')).data!);

  Future<String> startDeal({
    required String clientName,
    String? clientEmail,
    required String clientRole,
    String? partyRelation,
    String? tenancyId,
    String? agencyId,
    String? renewedFromCaseId,
    bool personal = false,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/cdd',
      data: {
        'clientName': clientName,
        'clientEmail': ?clientEmail,
        'clientRole': clientRole,
        'partyRelation': ?partyRelation,
        'tenancyId': ?tenancyId,
        'agencyId': ?agencyId,
        if (personal && agencyId == null && tenancyId == null) 'personal': true,
        'renewedFromCaseId': ?renewedFromCaseId,
      },
    );
    return response.data!['id'] as String;
  });

  /// Emails the client (when there is an address) and returns the link to send on
  /// WhatsApp as well. The link opens a page the client must sign in to.
  Future<({String url, bool emailed})> requestParticulars(String id) => _call(() async {
    final data = (await _dio.post<Map<String, dynamic>>('/api/v1/cdd/$id/request')).data!;
    return (url: data['url'] as String, emailed: data['emailed'] as bool);
  });

  Future<void> submitParticularsInPerson(String id, Map<String, dynamic> particulars) =>
      _call(() async {
        await _dio.post<Object>('/api/v1/cdd/$id/particulars', data: particulars);
      });

  Future<void> rescreen(String id) => _call(() async {
    await _dio.post<Object>('/api/v1/cdd/$id/rescreen');
  });

  Future<void> confirmIdSighted(String id) => _call(() async {
    await _dio.post<Object>('/api/v1/cdd/$id/id-check');
  });

  Future<void> assessRisk(
    String id,
    Map<String, bool> answers, {
    String? sourceOfFunds,
    Map<String, dynamic>? redFlags,
    Map<String, dynamic>? enhancedDetails,
    Map<String, dynamic>? ongoingReview,
    String? resSignatureDataUrl,
  }) => _call(() async {
    await _dio.post<Object>(
      '/api/v1/cdd/$id/risk',
      data: {
        'answers': answers,
        'sourceOfFunds': ?sourceOfFunds,
        'redFlags': ?redFlags,
        'enhancedDetails': ?enhancedDetails,
        'ongoingReview': ?ongoingReview,
        'resSignatureDataUrl': ?resSignatureDataUrl,
      },
    );
  });

  /// Sets the particulars aside and waits for corrected ones. A reason is needed unless
  /// they fail a rule; the server returns the one it recorded.
  Future<void> requestCorrection(String id, {String? reason}) => _call(() async {
    await _dio.post<Object>('/api/v1/cdd/$id/correction', data: {'reason': ?reason});
  });

  /// The receipt of a completed case, printed on the server; the link expires in ten minutes.
  Future<String> cddRecord(String id) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>('/api/v1/cdd/$id/record');
    return response.data!['url'] as String;
  });

  /// The landlord's and tenant's checks on a tenancy, or null outside the preview.
  Future<TenancyVerification?> tenancyVerification(String tenancyId) async {
    final data = (await _get<Map<String, dynamic>>('/api/v1/tenancies/$tenancyId/verification')).data!;
    return data['enabled'] == true ? TenancyVerification.fromJson(data) : null;
  }

  /// Starts the missing checks and emails each party with an address; returns the cases.
  Future<List<({String role, String caseId})>> verifyTenancy(String tenancyId, {List<String>? roles}) =>
      _call(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/api/v1/tenancies/$tenancyId/verification',
          data: {'roles': ?roles},
        );
        return [
          for (final started in response.data!['started'] as List)
            (role: (started as Map)['role'] as String, caseId: started['caseId'] as String),
        ];
      });

  Future<void> completeCase(String id) => _call(() async {
    await _dio.post<Object>('/api/v1/cdd/$id/complete');
  });

  Future<void> decideMatch(String matchId, {required bool confirmed, required String reason}) =>
      _call(() async {
        await _dio.post<Object>(
          '/api/v1/cdd/matches/$matchId/decision',
          data: {'decision': confirmed ? 'CONFIRMED_MATCH' : 'NOT_A_MATCH', 'reason': reason},
        );
      });

  Future<UserProfile> me() async {
    final data = await _read('/api/v1/me', 'me');
    return UserProfile.fromJson(data as Map<String, dynamic>);
  }

  Future<UserProfile> updateProfile({
    String? name,
    String? phone,
    String? country,
  }) => _call(() async {
    final owner = _cache.ownerId;
    final response = await _dio.patch<Map<String, dynamic>>(
      '/api/v1/me',
      data: {
        'name': ?name,
        'phone': ?phone,
        'country': ?country,
      },
    );
    _checkOwner(owner);
    if (owner != null) await _cache.writeForOwner(owner, 'me', response.data);
    final profile = UserProfile.fromJson(response.data!);
    retainView('me', profile);
    return profile;
  });

  /// Where this account works. The server answers with the profile [me] reads, and it
  /// is saved as that copy, so an agent who goes offline next is never asked again.
  Future<UserProfile> saveCountry(String country) => _call(() async {
    final owner = _cache.ownerId;
    final response = await _dio.put<Map<String, dynamic>>(
      '/api/v1/me/country',
      data: {'country': country},
    );
    _checkOwner(owner);
    if (owner != null) await _cache.writeForOwner(owner, 'me', response.data);
    return UserProfile.fromJson(response.data!);
  });

  /// Public, so it is read the same with or without a session.
  Future<Map<String, dynamic>> appConfig() async =>
      (await _get<Map<String, dynamic>>('/api/v1/app-config')).data!;

  Future<AgentBranding?> branding() async => AgentBranding.fromResponse(
    await _read('/api/v1/me/branding', 'branding') as Map<String, dynamic>,
  );

  Future<WorkspacePlan> plan() async => WorkspacePlan.fromJson(
    await _read('/api/v1/me/plan', 'plan') as Map<String, dynamic>,
  );

  Future<WorkspacePlan> selectedWorkspacePlan() async {
    final preference = await workspacePreference();
    final agencyId = switch (preference) {
      null || 'all' || 'personal' || 'landlord' || 'tenant' => 'personal',
      _ => preference,
    };
    Future<WorkspacePlan> fetch(String target) async => WorkspacePlan.fromJson(
      await _read(
            '/api/v1/me/plan?agencyId=${Uri.encodeQueryComponent(target)}',
            'plan:$target',
          )
          as Map<String, dynamic>,
    );
    try {
      return await fetch(agencyId);
    } on ApiFailure catch (error) {
      if (agencyId != 'personal' && error.statusCode == 404) {
        return fetch('personal');
      }
      rethrow;
    }
  }

  Future<StoreBillingStatus> playBillingStatus(String agencyId) async =>
      StoreBillingStatus.fromJson(
        (await _get<Map<String, dynamic>>(
          '/api/v1/billing/google-play',
          queryParameters: {'agencyId': agencyId},
          expectedOwnerId: currentOwnerId,
        )).data!,
      );

  Future<StoreBillingStatus> appleBillingStatus(String agencyId) async =>
      StoreBillingStatus.fromJson(
        (await _get<Map<String, dynamic>>(
          '/api/v1/billing/apple',
          queryParameters: {'agencyId': agencyId},
          expectedOwnerId: currentOwnerId,
        )).data!,
      );

  Future<Map<String, dynamic>> applePurchaseContext({
    required String agencyId,
    required String productId,
    required String expectedOwnerId,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/billing/apple/purchase-context',
      data: {'agencyId': agencyId, 'productId': productId},
      options: Options(
        extra: {'expectedOwnerId': expectedOwnerId},
        sendTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 45),
      ),
    );
    return response.data!;
  });

  Future<bool> verifyApplePurchase({
    required String signedTransaction,
    required String expectedOwnerId,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/billing/apple/verify',
      data: {'signedTransaction': signedTransaction},
      options: Options(
        extra: {'expectedOwnerId': expectedOwnerId},
        sendTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 60),
      ),
    );
    return response.data!['verified'] == true;
  });

  Future<PlayPurchaseContext> playPurchaseContext({
    required String agencyId,
    required String productId,
    required String expectedOwnerId,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/billing/google-play/purchase-context',
      data: {'agencyId': agencyId, 'productId': productId},
      options: Options(
        extra: {'expectedOwnerId': expectedOwnerId},
        sendTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 45),
      ),
    );
    return PlayPurchaseContext.fromJson(response.data!);
  });

  Future<PlayVerification> verifyPlayPurchase({
    required String purchaseToken,
    required String expectedOwnerId,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/billing/google-play/verify',
      data: {'purchaseToken': purchaseToken},
      options: Options(
        extra: {'expectedOwnerId': expectedOwnerId},
        sendTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 45),
      ),
    );
    return PlayVerification.fromJson(response.data!);
  });

  Future<AgentBranding?> saveBranding(Map<String, dynamic> body) =>
      _call(() async {
        final response = await _dio.put<Map<String, dynamic>>(
          '/api/v1/me/branding',
          data: body,
        );
        return AgentBranding.fromResponse(response.data!);
      });

  /// The language the app is showing. The server writes this person's notifications
  /// and emails in it.
  Future<void> saveLanguage(String locale) => _call(() async {
    await _dio.put<Map<String, dynamic>>(
      '/api/v1/me/language',
      data: {'locale': locale},
    );
  });

  /// The raw image is the body. The server decides what it is from its bytes.
  Future<AgentBranding?> uploadBrandingLogo(Uint8List bytes) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/me/branding/logo',
      data: bytes,
      options: Options(
        contentType: 'application/octet-stream',
        headers: {'content-length': bytes.length},
      ),
    );
    return AgentBranding.fromResponse(response.data!);
  });

  Future<AgentBranding?> removeBrandingLogo() => _call(() async {
    final response = await _dio.delete<Map<String, dynamic>>(
      '/api/v1/me/branding/logo',
    );
    return AgentBranding.fromResponse(response.data!);
  });

  /// Prints the signed report on the server; the link expires in ten minutes.
  Future<String> reportPdf(String inspectionId) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/inspections/$inspectionId/pdf',
      options: Options(receiveTimeout: const Duration(seconds: 180)),
    );
    return response.data!['url'] as String;
  });

  Future<List<TenancySummary>> tenancies() async {
    final data = await _read('/api/v1/tenancies', 'tenancies');
    return (data as List<dynamic>)
        .map((json) => TenancySummary.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  Future<List<TenancySummary>> tenancyWork({
    String? agencyId,
    bool personal = false,
    String? party,
  }) async {
    final route = Uri(
      path: '/api/v1/tenancies',
      queryParameters: {
        'agencyId': ?agencyId,
        if (personal) 'personal': 'true',
        'party': ?party,
      },
    ).toString();
    final data = await _read(route, route);
    return (data as List<dynamic>)
        .map((json) => TenancySummary.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  /// Pre-lease properties owned by the signed-in landlord before a tenancy exists.
  /// Returns an empty list on 404 or offline first launch so rolling updates and
  /// cached active-tenancy homes never break.
  Future<List<OwnedPropertySummary>> ownedProperties() async {
    try {
      final data = await _read('/api/v1/owned-properties', 'owned-properties');
      return (data as List<dynamic>)
          .map(
            (json) => OwnedPropertySummary.fromJson(
              json as Map<String, dynamic>,
            ),
          )
          .toList();
    } on ApiFailure catch (error) {
      if (error.statusCode == 404) return const [];
      rethrow;
    } on _NothingSaved {
      return const [];
    }
  }

  static const _reminderCacheKey = 'dismissed-inspection-reminders';

  Future<Set<String>> dismissedInspectionReminders(String? owner) async {
    _checkOwner(owner);
    if (owner == null) return {};
    final saved = await _cache.readForOwner(owner, _reminderCacheKey);
    _checkOwner(owner);
    return saved is List ? saved.whereType<String>().toSet() : <String>{};
  }

  Future<void> saveDismissedInspectionReminders(String? owner, Set<String> ids) async {
    _checkOwner(owner);
    if (owner == null ||
        !await _cache.writeForOwner(owner, _reminderCacheKey, ids.toList())) {
      throw ApiFailure(t.homeReminderSaveFailed, null);
    }
    _checkOwner(owner);
  }

  /// Home's tasks for one context: `work` (narrowed by team or personal), `landlord`
  /// or `tenant`. Saved per route, so one context's copy never shows for another.
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async {
    final route = Uri(
      path: '/api/v1/home',
      queryParameters: {
        'context': context,
        'agencyId': ?agencyId,
        if (personal) 'personal': 'true',
      },
    ).toString();
    return HomeTasks.fromJson(await _read(route, route) as Map<String, dynamic>);
  }

  Future<String?> workspacePreference() async {
    final owner = _cache.ownerId;
    final value = await _cache.read('workspace');
    _checkOwner(owner);
    return value is String ? value : null;
  }

  Future<void> saveWorkspacePreference(String? value) async {
    if (_savedOnly) return;
    final owner = _cache.ownerId;
    if (owner != null) await _cache.writeForOwner(owner, 'workspace', value);
    _checkOwner(owner);
  }

  Future<TenancyDetail> tenancy(String tenancyId) async {
    final data = await _read(
      '/api/v1/tenancies/$tenancyId',
      'tenancy:$tenancyId',
    );
    return TenancyDetail.fromJson(data as Map<String, dynamic>);
  }

  Future<AgencyIndex> agencies() async => AgencyIndex.fromJson(
    await _read('/api/v1/agencies', 'agencies') as Map<String, dynamic>,
  );

  Future<AgencyDetail> agency(String id) async => AgencyDetail.fromJson(
    await _read('/api/v1/agencies/$id', 'agency:$id') as Map<String, dynamic>,
  );

  Future<AgencyDetail> createAgency(String name) => _call(
    () async => AgencyDetail.fromJson(
      (await _dio.post<Map<String, dynamic>>(
        '/api/v1/agencies',
        data: {'name': name.trim()},
      )).data!,
    ),
  );

  Future<void> renameAgency(String id, String name) => _call(() async {
    await _dio.patch<Object>(
      '/api/v1/agencies/$id',
      data: {'name': name.trim()},
    );
  });

  Future<AgentBranding?> saveAgencyBranding(
    String id,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.put<Map<String, dynamic>>(
      '/api/v1/agencies/$id/branding',
      data: body,
    );
    return AgentBranding.fromResponse(response.data!);
  });

  Future<AgentBranding?> uploadAgencyBrandingLogo(String id, Uint8List bytes) =>
      _call(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/api/v1/agencies/$id/branding/logo',
          data: bytes,
          options: Options(
            contentType: 'application/octet-stream',
            headers: {'content-length': bytes.length},
          ),
        );
        return AgentBranding.fromResponse(response.data!);
      });

  Future<AgentBranding?> removeAgencyBrandingLogo(String id) => _call(
    () async => AgentBranding.fromResponse(
      (await _dio.delete<Map<String, dynamic>>(
        '/api/v1/agencies/$id/branding/logo',
      )).data!,
    ),
  );

  Future<void> inviteAgencyMember(String id, String email, String role) =>
      _call(() async {
        await _dio.post<Object>(
          '/api/v1/agencies/$id/members',
          data: {'email': email.trim().toLowerCase(), 'role': role},
        );
      });

  Future<bool> changeAgencyMember(
    String id,
    String memberId,
    Map<String, dynamic> data,
  ) => _call(() async {
    final response = await _dio.patch<Map<String, dynamic>>(
      '/api/v1/agencies/$id/members/$memberId',
      data: data,
    );
    return response.data?['accessRemoved'] == true;
  });

  Future<void> answerAgencyInvitation(
    String id,
    String invitationId, {
    required bool accept,
  }) => _call(() async {
    await _dio.post<Object>(
      '/api/v1/agencies/$id/invitations/$invitationId',
      data: {'action': accept ? 'accept' : 'decline'},
    );
  });

  Future<bool> assignTenancy(String id, Map<String, dynamic> data) =>
      _call(() async {
        final response = await _dio.patch<Map<String, dynamic>>(
          '/api/v1/tenancies/$id/assignment',
          data: data,
        );
        return response.data?['accessRemoved'] == true;
      });

  /// Access is read fresh; a cached copy cannot confirm who may collaborate now.
  Future<TenancyAccess> tenancyAccess(String tenancyId) async {
    final response = await _get<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/access',
    );
    return TenancyAccess.fromJson(response.data!);
  }

  Future<void> addTenancyCollaborator(String tenancyId, String email) =>
      _call(() async {
        await _dio.post<Object>(
          '/api/v1/tenancies/$tenancyId/access',
          data: {'email': email.trim().toLowerCase()},
        );
      });

  Future<void> removeTenancyCollaborator(
    String tenancyId,
    String stakeholderId,
  ) => _call(() async {
    await _dio.delete<Object>(
      '/api/v1/tenancies/$tenancyId/access/$stakeholderId',
    );
  });

  Future<TenantHandover?> handover(String inspectionId) async {
    try {
      final response = await _get<Map<String, dynamic>>(
        '/api/v1/inspections/$inspectionId/handover',
      );
      return response.data == null
          ? null
          : TenantHandover.fromJson(response.data!);
    } on ApiFailure catch (error) {
      // Unsigned, missing and inaccessible handovers share the same absence.
      if (error.statusCode == 404) return null;
      rethrow;
    }
  }

  Future<void> updateTenancyTerms(
    String tenancyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    await _dio.patch('/api/v1/tenancies/$tenancyId', data: body);
  });

  Future<void> updateTenancyDetails(
    String tenancyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    await _dio.patch('/api/v1/tenancies/$tenancyId/details', data: body);
  });

  Future<void> updatePropertyDetails(
    String propertyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    await _dio.patch('/api/v1/properties/$propertyId/details', data: body);
  });

  Future<Map<String, dynamic>> invitePropertyLandlord(String propertyId) =>
      _call(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/api/v1/properties/$propertyId/landlord-invite',
        );
        return response.data ?? const {};
      });

  Future<Map<String, dynamic>> invitePropertyTenant(String propertyId) =>
      _call(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/api/v1/properties/$propertyId/tenant-invite',
        );
        return response.data ?? const {};
      });

  Future<List<MaintenanceCaseSummary>> maintenanceCases(
    String tenancyId,
  ) async {
    final data = await _read(
      '/api/v1/tenancies/$tenancyId/maintenance',
      'maintenance:$tenancyId',
    );
    return (data as List<dynamic>)
        .map(
          (json) =>
              MaintenanceCaseSummary.fromJson(json as Map<String, dynamic>),
        )
        .toList();
  }

  Future<MaintenanceCaseDetail> maintenanceCase(String caseId) async {
    final data = await _read(
      '/api/v1/maintenance/$caseId',
      'maintenance-case:$caseId',
    );
    return MaintenanceCaseDetail.fromJson(data as Map<String, dynamic>);
  }

  Future<List<PropertyEntry>> properties({String state = 'active'}) async {
    final data = (await _get<Map<String, dynamic>>(
      '/api/v1/properties',
      queryParameters: {'state': state},
    )).data!;
    return (data['properties'] as List<dynamic>)
        .map((value) => PropertyEntry.fromJson(value as Map<String, dynamic>))
        .toList();
  }

  Future<PropertySettings> propertySettings(String id) async =>
      PropertySettings.fromJson(
        (await _get<Map<String, dynamic>>('/api/v1/properties/$id')).data!,
      );

  Future<PropertySettings> changePropertyState(
    String id,
    String action, {
    String? confirmation,
  }) => _call(
    () async => PropertySettings.fromJson(
      (await _dio.patch<Map<String, dynamic>>(
        '/api/v1/properties/$id',
        data: {'action': action, 'confirmation': ?confirmation},
      )).data!,
    ),
  );

  Future<PropertyTimeline> propertyTimeline(String propertyId) async {
    final data = await _read(
      '/api/v1/properties/$propertyId/timeline',
      'property-timeline:$propertyId',
    );
    return PropertyTimeline.fromJson(data as Map<String, dynamic>);
  }

  Future<PropertyHistory> propertyHistory(
    String propertyId, {
    bool deletions = false,
  }) async {
    final data = await _read(
      '/api/v1/properties/$propertyId/history${deletions ? '?filter=deletions' : ''}',
      'property-history:$propertyId:${deletions ? 'deletions' : 'all'}',
    );
    return PropertyHistory.fromJson(data as Map<String, dynamic>);
  }

  Future<void> restoreFromBin(String binItemId) => _call(() async {
    await _dio.post<void>('/api/v1/bin/$binItemId/restore');
  });

  Future<SignedReport> report(String inspectionId) async {
    final data = await _read(
      '/api/v1/inspections/$inspectionId/report',
      'report:$inspectionId',
    );
    return SignedReport.fromJson(data as Map<String, dynamic>);
  }

  Future<List<PropertyAssetSummary>> propertyAssets(String propertyId) async {
    final data = await _read(
      '/api/v1/properties/$propertyId/assets',
      'property-assets:$propertyId',
    );
    return (data as List<dynamic>)
        .map(
          (json) => PropertyAssetSummary.fromJson(json as Map<String, dynamic>),
        )
        .toList();
  }

  Future<String> createPropertyAsset(
    String propertyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/assets',
      data: body,
    );
    return response.data!['id'] as String;
  });

  Future<void> updatePropertyAsset(
    String propertyId,
    String assetId,
    Map<String, dynamic> body,
  ) => _call(() async {
    await _dio.patch(
      '/api/v1/properties/$propertyId/assets/$assetId',
      data: body,
    );
  });

  Future<void> retirePropertyAsset(String propertyId, String assetId) =>
      updatePropertyAsset(propertyId, assetId, {'action': 'retire'});

  Future<String> createMaintenanceCase(
    String tenancyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/maintenance',
      data: body,
    );
    return response.data!['id'] as String;
  });

  Future<void> updateMaintenanceCase(
    String caseId,
    String status, {
    String? resolutionReason,
  }) => _call(() async {
    await _dio.patch(
      '/api/v1/maintenance/$caseId',
      data: {'status': status, 'resolutionReason': resolutionReason},
    );
  });

  Future<void> deleteMaintenanceCase(String caseId) => _call(() async {
    await _dio.delete('/api/v1/maintenance/$caseId');
  });

  Future<void> recordMoveInDefect(String caseId, Map<String, dynamic> body) =>
      _call(() async {
        await _dio.post(
          '/api/v1/maintenance/$caseId/move-in-defect',
          data: body,
        );
      });

  Future<void> disputeAddendum(String addendumId, String reason) =>
      _call(() async {
        await _dio.post(
          '/api/v1/addenda/$addendumId/dispute',
          data: {'reason': reason},
        );
      });

  Future<void> annotateMaintenanceEvidence(
    String caseId,
    String evidenceId,
    Map<String, dynamic>? annotations,
  ) => _call(() async {
    await _dio.patch(
      '/api/v1/maintenance/$caseId/evidence/$evidenceId',
      data: {'annotations': annotations},
    );
  });

  Future<void> addMaintenanceComment(String caseId, String body) =>
      _call(() async {
        await _dio.post(
          '/api/v1/maintenance/$caseId/events',
          data: {'body': body},
        );
      });

  Future<String> addMaintenanceVisit(
    String caseId, {
    String? providerId,
    DateTime? scheduledAt,
    DateTime? completedAt,
    String? notes,
    String? cost,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/maintenance/$caseId/visits',
      data: {
        'providerId': providerId,
        'scheduledAt': scheduledAt?.toUtc().toIso8601String(),
        'completedAt': completedAt?.toUtc().toIso8601String(),
        'notes': notes,
        'cost': cost,
      },
    );
    return response.data!['id'] as String;
  });

  Future<void> verifyMaintenanceVisit(
    String caseId,
    String visitId,
    String outcome, {
    String? note,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/maintenance/$caseId/visits/$visitId/verification',
      data: {'outcome': outcome, 'note': note},
    );
  });

  Future<void> proposeResponsibility(
    String caseId,
    Map<String, dynamic> body,
  ) => _call(() async {
    await _dio.post('/api/v1/maintenance/$caseId/responsibility', data: body);
  });

  /// [decision] is ACCEPT, REJECT (note required) or WITHDRAW.
  Future<void> answerResponsibility(
    String caseId,
    String proposalId,
    String decision, {
    String? note,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/maintenance/$caseId/responsibility/$proposalId',
      data: {'decision': decision, 'note': ?note},
    );
  });

  Future<List<ServiceProviderModel>> serviceProviders({
    String? category,
  }) async {
    final response = await _get<Map<String, dynamic>>(
      '/api/v1/service-providers',
      queryParameters: category == null ? const {} : {'category': category},
    );
    return (response.data!['providers'] as List<dynamic>)
        .map(
          (json) => ServiceProviderModel.fromJson(json as Map<String, dynamic>),
        )
        .toList();
  }

  Future<List<NotificationModel>> notifications() async {
    final data = await _read('/api/v1/notifications', 'notifications');
    return (data as List<dynamic>)
        .map((json) => NotificationModel.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  Future<void> markNotificationRead(String id) => _call(() async {
    await _dio.patch('/api/v1/notifications/$id');
  });

  Future<void> registerPushDevice(String token, String platform) =>
      _call(() async {
        await _dio.post(
          '/api/v1/notifications/device',
          data: {'token': token, 'platform': platform},
        );
      });

  Future<void> disablePushDevice(String token) => _call(() async {
    await _dio.delete('/api/v1/notifications/device', data: {'token': token});
  });

  Future<InspectionDetail> inspection(String id) async {
    final owner = _cache.ownerId;
    final data = await _read('/api/v1/inspections/$id', 'inspection:$id');
    final detail = InspectionDetail.fromJson(data as Map<String, dynamic>);
    _checkOwner(owner);
    if (owner == null) return detail;
    final cached = await _cache.readForOwner(owner, 'inspections');
    _checkOwner(owner);
    final summaries = cached == null
        ? <dynamic>[]
        : List<dynamic>.from(cached as List<dynamic>);
    final summary = {
      'id': detail.id,
      'tenancyId': detail.tenancyRecordId,
      'kind': detail.kind,
      'status': detail.status,
      'property': detail.property,
      'tenant': detail.tenant,
      'rooms': detail.rooms.length,
    };
    final previous = summaries.indexWhere(
      (entry) => entry is Map && entry['id'] == detail.id,
    );
    if (previous == -1) {
      summaries.insert(0, summary);
    } else {
      summaries[previous] = summary;
    }
    await _cache.writeForOwner(owner, 'inspections', summaries);
    _checkOwner(owner);
    return detail;
  }

  Future<RoomDetail> room(String inspectionId, String roomId) async {
    final data = await _read(
      '/api/v1/inspections/$inspectionId/rooms/$roomId',
      'room:$inspectionId:$roomId',
    );
    return RoomDetail.fromJson(data as Map<String, dynamic>);
  }

  Future<List<StartableProperty>> startableProperties() async {
    const route = '/api/v1/properties/startable';
    final data = await _read(route, route);
    return (data as List<dynamic>)
        .map((json) => StartableProperty.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  /// Never saved on the phone: a lookup is only useful with a connection.
  Future<List<AddressMatch>> searchAddresses(
    String query, {
    String country = 'SG',
  }) async {
    final response = await _get<List<dynamic>>(
      '/api/v1/addresses',
      queryParameters: {'q': query, 'country': country},
    );
    return response.data!
        .map((json) => AddressMatch.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  static const _agreementMaxAttachBytes = 10 * 1024 * 1024;
  static const _supportingDocumentMimes = {
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
  };

  static String? _mimeFromAgreementExtension(String name) {
    final lower = name.trim().toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.heic')) return 'image/heic';
    if (lower.endsWith('.heif')) return 'image/heif';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return null;
  }

  static String? _sniffAgreementMime(Uint8List bytes) {
    if (bytes.length >= 5 &&
        bytes[0] == 0x25 &&
        bytes[1] == 0x50 &&
        bytes[2] == 0x44 &&
        bytes[3] == 0x46 &&
        bytes[4] == 0x2D) {
      return 'application/pdf';
    }
    if (bytes.length >= 3 &&
        bytes[0] == 0xFF &&
        bytes[1] == 0xD8 &&
        bytes[2] == 0xFF) {
      return 'image/jpeg';
    }
    if (bytes.length >= 4 &&
        bytes[0] == 0x89 &&
        bytes[1] == 0x50 &&
        bytes[2] == 0x4E &&
        bytes[3] == 0x47) {
      return 'image/png';
    }
    if (bytes.length >= 12 &&
        bytes[0] == 0x52 &&
        bytes[1] == 0x49 &&
        bytes[2] == 0x46 &&
        bytes[3] == 0x46 &&
        bytes[8] == 0x57 &&
        bytes[9] == 0x45 &&
        bytes[10] == 0x42 &&
        bytes[11] == 0x50) {
      return 'image/webp';
    }
    if (bytes.length >= 12 &&
        bytes[4] == 0x66 &&
        bytes[5] == 0x74 &&
        bytes[6] == 0x79 &&
        bytes[7] == 0x70) {
      final brand = String.fromCharCodes(bytes.sublist(8, 12)).toLowerCase();
      if (brand == 'mif1' || brand == 'msf1' || brand == 'heif') {
        return 'image/heif';
      }
      return 'image/heic';
    }
    return null;
  }

  static String _extensionForAgreementMime(String mime) => switch (mime) {
    'application/pdf' => '.pdf',
    'image/heic' => '.heic',
    'image/heif' => '.heif',
    'image/png' => '.png',
    'image/webp' => '.webp',
    'image/jpeg' => '.jpg',
    _ => '.bin',
  };

  static ({String name, String? mime}) _detectAgreementFile(
    XFile file,
    Uint8List bytes,
    String fallbackStem,
  ) {
    final declared = file.mimeType?.trim().toLowerCase().split(';').first.trim();
    String? mime;
    if (declared != null && declared.isNotEmpty) {
      mime = declared == 'image/jpg' ? 'image/jpeg' : declared;
    }
    mime ??=
        _mimeFromAgreementExtension(file.name) ??
        _mimeFromAgreementExtension(file.path) ??
        _sniffAgreementMime(bytes);
    final rawName = file.name.trim();
    final name = rawName.isNotEmpty
        ? rawName
        : '$fallbackStem${mime != null ? _extensionForAgreementMime(mime) : '.bin'}';
    return (name: name, mime: mime);
  }

  /// Extracts property, party, lease amounts, dates, and clause flags from an
  /// uploaded Tenancy Agreement PDF or up to 6 page photos.
  Future<AgreementExtractResult> extractTenancyAgreement({
    required List<XFile> files,
    String country = 'SG',
    CancelToken? cancelToken,
  }) => _call(() async {
    final formData = FormData();
    formData.fields.add(MapEntry('country', country));
    for (var i = 0; i < files.length; i++) {
      final file = files[i];
      final bytes = await file.readAsBytes();
      final detected = _detectAgreementFile(file, bytes, 'agreement-${i + 1}');
      final mime = detected.mime ?? 'application/octet-stream';
      formData.files.add(
        MapEntry(
          'files',
          MultipartFile.fromBytes(
            bytes,
            filename: detected.name,
            contentType: DioMediaType.parse(mime),
          ),
        ),
      );
    }
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/agreements/extract',
      data: formData,
      cancelToken: cancelToken,
      options: Options(receiveTimeout: const Duration(seconds: 90)),
    );
    return AgreementExtractResult.fromJson(response.data!);
  });

  Future<List<Contact>> contacts() async {
    const route = '/api/v1/contacts';
    final data = await _read(route, route);
    return (data as List<dynamic>)
        .map((json) => Contact.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  Future<String> createInspection(Map<String, dynamic> body) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/inspections',
      data: body,
    );
    return response.data!['id'] as String;
  });

  Future<String> addRoom(String inspectionId, String name) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/inspections/$inspectionId/rooms',
      data: {'name': name},
    );
    return response.data!['id'] as String;
  });

  Future<void> renameRoom(String inspectionId, String roomId, String name) =>
      _call(() async {
        await _dio.patch(
          '/api/v1/inspections/$inspectionId/rooms/$roomId',
          data: {'name': name},
        );
      });

  Future<void> deleteRoom(String inspectionId, String roomId) =>
      _call(() async {
        await _dio.delete('/api/v1/inspections/$inspectionId/rooms/$roomId');
      });

  Future<void> finishRoom(String inspectionId, String roomId) => _call(
    () async {
      await _dio.post('/api/v1/inspections/$inspectionId/rooms/$roomId/finish');
    },
  );

  Future<void> markRoomReviewed(
    String inspectionId,
    String roomId, {
    bool nothingToRecord = false,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/inspections/$inspectionId/rooms/$roomId/review',
      data: {if (nothingToRecord) 'nothingToRecord': true},
    );
  });

  Future<String> addItem(String inspectionId, String roomId) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/inspections/$inspectionId/rooms/$roomId/items',
    );
    return response.data!['id'] as String;
  });

  Future<void> updateItem(
    String inspectionId,
    String itemId,
    Map<String, dynamic> data,
  ) => _call(() async {
    await _dio.patch(
      '/api/v1/inspections/$inspectionId/items/$itemId',
      data: data,
    );
  });

  /// A copy of a line with its structure only: no serial, reading, notes or photos.
  Future<String> duplicateItem(String inspectionId, String itemId) =>
      _call(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/api/v1/inspections/$inspectionId/items/$itemId/duplicate',
        );
        return response.data!['id'] as String;
      });

  /// One condition for lines selected in one room.
  Future<void> setItemsCondition(
    String inspectionId,
    String roomId,
    List<String> itemIds,
    String condition,
  ) => _call(() async {
    await _dio.post(
      '/api/v1/inspections/$inspectionId/rooms/$roomId/items/condition',
      data: {'itemIds': itemIds, 'condition': condition},
    );
  });

  Future<void> deleteItem(String inspectionId, String itemId) =>
      _call(() async {
        await _dio.delete('/api/v1/inspections/$inspectionId/items/$itemId');
      });

  Future<void> completeReview(String inspectionId) => _call(() async {
    await _dio.post('/api/v1/inspections/$inspectionId/review');
  });

  Future<void> changeCheckOutSigning(String id, String action, int round) =>
      _call(() async {
        await _dio.post(
          '/api/v1/inspections/$id/checkout-signing',
          data: {'action': action, 'round': round},
        );
      });

  /// The signed-in landlord or tenant signs their own report.
  Future<void> signOwnReport(
    String inspectionId,
    String imageData, {
    int round = 0,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/inspections/$inspectionId/report/signature',
      data: {'imageData': imageData, if (round != 0) 'round': round},
    );
  });

  /// The signed-in landlord or tenant acknowledges an update to their report. Like
  /// signing, the server takes the party from the token, not from the request.
  Future<void> acknowledgeAddendum(String addendumId) => _call(() async {
    await _dio.post('/api/v1/addenda/$addendumId/acknowledgement');
  });

  /// The report a published update belongs to, for a notification that names only the
  /// update.
  Future<String> addendumReport(String addendumId) async {
    final response = await _get<Map<String, dynamic>>(
      '/api/v1/addenda/$addendumId',
    );
    return response.data!['inspectionId'] as String;
  }

  /// The landlord or tenant acknowledges on this (the agent's) phone. The server checks
  /// the party belongs to the tenancy.
  Future<void> acknowledgeAddendumInPerson(
    String addendumId,
    String stakeholderId,
  ) => _call(() async {
    await _dio.post(
      '/api/v1/addenda/$addendumId/in-person-acknowledgement',
      data: {'stakeholderId': stakeholderId},
    );
  });

  /// Agrees or disputes the deposit statement in assessment `version`. With no
  /// `stakeholderId` the party is whoever holds the token; with one, a party answering
  /// on this (the agent's) phone, which the server checks belongs to the tenancy.
  Future<void> answerDepositStatement(
    String inspectionId, {
    required int version,
    required bool agreed,
    String? reason,
    String? stakeholderId,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/inspections/$inspectionId/deposit-statement',
      data: {
        'version': version,
        'answer': agreed ? 'AGREED' : 'DISPUTED',
        'reason': ?reason,
        'stakeholderId': ?stakeholderId,
      },
    );
  });

  /// "Add to the report as an update" on a resolved repair. Returns the check-in whose
  /// draft update now carries it, where the agent finishes and publishes it.
  Future<String> addendumFromMaintenanceCase(String caseId) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/maintenance/$caseId/addendum',
    );
    return response.data!['inspectionId'] as String;
  });

  /// Private tenancy files are read live; a signed URL is only requested on opening one.
  Future<SupportingDocuments> supportingDocuments(
    String tenancyId, {
    required String? ownerId,
  }) async {
    final owner = ownerId;
    _checkOwner(owner);
    final response = await _get<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents',
      expectedOwnerId: owner,
    );
    _checkOwner(owner);
    return SupportingDocuments.fromJson(response.data!);
  }

  Future<SupportingDocuments> requestSupportingDocument(
    String tenancyId, {
    required String clientId,
    required String title,
    required String? ownerId,
  }) => _call(() async {
    final owner = ownerId;
    _checkOwner(owner);
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents',
      data: {'clientId': clientId, 'title': title},
      options: Options(extra: {'expectedOwnerId': ?owner}),
    );
    _checkOwner(owner);
    return SupportingDocuments.fromJson(response.data!);
  });

  Future<String> supportingDocumentUrl(
    String tenancyId,
    String requestId,
    String fileId, {
    required String? ownerId,
  }) async {
    final owner = ownerId;
    _checkOwner(owner);
    final response = await _get<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents/$requestId/files/$fileId',
      expectedOwnerId: owner,
    );
    _checkOwner(owner);
    return response.data!['url'] as String;
  }

  Future<AgreementClauseAnalysis> agreementClauseAnalysis(
    String tenancyId,
    String fileId, {
    required String? ownerId,
  }) async {
    _checkOwner(ownerId);
    final response = await _get<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents/agreement/files/$fileId/analysis',
      expectedOwnerId: ownerId,
    );
    _checkOwner(ownerId);
    return AgreementClauseAnalysis.fromJson(response.data!);
  }

  Future<SupportingDocuments> confirmAgreementTerms(
    String tenancyId,
    Map<String, dynamic> body, {
    required String? ownerId,
  }) => _call(() async {
    _checkOwner(ownerId);
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents/agreement/terms',
      data: body,
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
    _checkOwner(ownerId);
    return SupportingDocuments.fromJson(response.data!);
  });

  Future<SupportingDocuments> prepareAgreementUpload(
    String tenancyId, {
    required String? ownerId,
  }) => _call(() async {
    _checkOwner(ownerId);
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents/agreement',
      data: const <String, dynamic>{},
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
    _checkOwner(ownerId);
    return SupportingDocuments.fromJson(response.data!);
  });

  /// Direct signed-URL upload for a PDF or image into the tenancy's
  /// agreement slot.
  Future<SupportingDocuments> uploadAgreementBytes(
    String tenancyId, {
    required String clientId,
    required String fileName,
    required String mimeType,
    required Uint8List bytes,
    required String? ownerId,
  }) => _call(() async {
    _checkOwner(ownerId);
    final prepared = await prepareAgreementUpload(
      tenancyId,
      ownerId: ownerId,
    );
    final requestId = prepared.agreement.requestId;
    if (requestId == null) {
      throw const ApiFailure('Could not prepare tenancy agreement upload.', null);
    }
    final metadata = {
      'clientId': clientId,
      'fileName': fileName,
      'mimeType': mimeType,
      'byteSize': bytes.length,
    };
    final uploadRes = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents/$requestId/upload-url',
      data: metadata,
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
    _checkOwner(ownerId);
    final permission = uploadRes.data!;
    if (permission['alreadyRegistered'] != true) {
      if (permission['alreadyUploaded'] != true) {
        final signedUrl = permission['signedUrl'] as String?;
        if (signedUrl == null) {
          throw const ApiFailure('Could not start upload. Try again.', null);
        }
        final client = _signedUrlClient();
        try {
          await client.put<void>(
            signedUrl,
            data: bytes,
            options: Options(headers: {'Content-Type': mimeType}),
          );
        } finally {
          client.close(force: true);
        }
      }
      await _dio.post<Map<String, dynamic>>(
        '/api/v1/tenancies/$tenancyId/documents/$requestId/files',
        data: metadata,
        options: Options(extra: {'expectedOwnerId': ?ownerId}),
      );
    }
    return supportingDocuments(tenancyId, ownerId: ownerId);
  });

  /// Best-effort upload of a picked tenancy agreement file into the tenancy's
  /// agreement slot. Never throws so tenancy creation cannot fail if upload does.
  Future<bool> attachAgreementFileBestEffort({
    required String tenancyId,
    required XFile file,
    required String clientId,
    String? ownerId,
  }) async {
    try {
      final bytes = await file.readAsBytes();
      if (bytes.isEmpty || bytes.length > _agreementMaxAttachBytes) {
        return false;
      }
      final detected = _detectAgreementFile(file, bytes, 'tenancy-agreement');
      final mimeType = detected.mime;
      if (mimeType == null || !_supportingDocumentMimes.contains(mimeType)) {
        return false;
      }
      await uploadAgreementBytes(
        tenancyId,
        clientId: clientId,
        fileName: detected.name,
        mimeType: mimeType,
        bytes: bytes,
        ownerId: ownerId ?? currentOwnerId,
      );
      return true;
    } catch (error) {
      debugPrint('Best-effort agreement attach skipped: $error');
      return false;
    }
  }

  Future<SupportingDocuments> preparePriorConditionReport(
    String tenancyId, {
    required String? ownerId,
  }) => _call(() async {
    _checkOwner(ownerId);
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents/prior-report',
      data: const <String, dynamic>{},
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
    _checkOwner(ownerId);
    return SupportingDocuments.fromJson(response.data!);
  });

  /// Direct signed-URL upload for a PDF or image into the tenancy's
  /// prior condition report slot.
  Future<SupportingDocuments> uploadPriorConditionReportBytes(
    String tenancyId, {
    required String clientId,
    required String fileName,
    required String mimeType,
    required Uint8List bytes,
    required String? ownerId,
  }) => _call(() async {
    _checkOwner(ownerId);
    final prepared = await preparePriorConditionReport(
      tenancyId,
      ownerId: ownerId,
    );
    final requestId = prepared.priorConditionReport.requestId;
    if (requestId == null) {
      throw const ApiFailure('Could not prepare prior condition report.', null);
    }
    final metadata = {
      'clientId': clientId,
      'fileName': fileName,
      'mimeType': mimeType,
      'byteSize': bytes.length,
    };
    final uploadRes = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/documents/$requestId/upload-url',
      data: metadata,
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
    _checkOwner(ownerId);
    final permission = uploadRes.data!;
    if (permission['alreadyRegistered'] != true) {
      if (permission['alreadyUploaded'] != true) {
        final signedUrl = permission['signedUrl'] as String?;
        if (signedUrl == null) {
          throw const ApiFailure('Could not start upload. Try again.', null);
        }
        final client = _signedUrlClient();
        try {
          await client.put<void>(
            signedUrl,
            data: bytes,
            options: Options(headers: {'Content-Type': mimeType}),
          );
        } finally {
          client.close(force: true);
        }
      }
      await _dio.post<Map<String, dynamic>>(
        '/api/v1/tenancies/$tenancyId/documents/$requestId/files',
        data: metadata,
        options: Options(extra: {'expectedOwnerId': ?ownerId}),
      );
    }
    return supportingDocuments(tenancyId, ownerId: ownerId);
  });

  Future<({List<PropertyFloorPlan> floorPlans, bool canEdit})>
  propertyFloorPlans(String propertyId) async {
    final data = await _read(
      '/api/v1/properties/$propertyId/floor-plans',
      'floor-plans:$propertyId',
    );
    final map = data as Map<String, dynamic>;
    return (
      floorPlans: PropertyFloorPlan.listFromJson(map['floorPlans']),
      canEdit: map['canEdit'] == true,
    );
  }

  /// Uploads a floor plan image or PDF straight to private storage via signed URL,
  /// then registers it with optional LiDAR pin hints and area.
  Future<List<PropertyFloorPlan>> uploadFloorPlanBytes(
    String propertyId, {
    required String clientId,
    required String label,
    required String mimeType,
    required Uint8List bytes,
    String source = 'UPLOAD',
    double? areaSqm,
    List<Map<String, dynamic>>? pins,
  }) => _call(() async {
    final basePayload = {
      'clientId': clientId,
      'label': label,
      'mimeType': mimeType,
      'byteSize': bytes.length,
      'source': source,
      'areaSqm': ?areaSqm,
    };
    final uploadRes = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/floor-plans/upload-url',
      data: basePayload,
    );
    final permission = uploadRes.data!;
    if (permission['alreadyRegistered'] != true) {
      if (permission['alreadyUploaded'] != true) {
        final signedUrl = permission['signedUrl'] as String?;
        if (signedUrl == null) {
          throw const ApiFailure('Could not start floor plan upload.', null);
        }
        final client = _signedUrlClient();
        try {
          await client.put<void>(
            signedUrl,
            data: bytes,
            options: Options(headers: {'Content-Type': mimeType}),
          );
        } finally {
          client.close(force: true);
        }
      }
      final registerRes = await _dio.post<Map<String, dynamic>>(
        '/api/v1/properties/$propertyId/floor-plans',
        data: {
          ...basePayload,
          if (pins != null && pins.isNotEmpty) 'pins': pins,
        },
      );
      return PropertyFloorPlan.listFromJson(registerRes.data!['floorPlans']);
    }
    final refreshed = await propertyFloorPlans(propertyId);
    return refreshed.floorPlans;
  });

  Future<List<PropertyFloorPlan>> saveFloorPlanPins(
    String propertyId,
    String floorPlanId,
    List<FloorPlanPin> pins,
  ) => _call(() async {
    final response = await _dio.put<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/floor-plans/$floorPlanId/pins',
      data: {'pins': pins.map((pin) => pin.toPayload()).toList()},
    );
    return PropertyFloorPlan.listFromJson(response.data!['floorPlans']);
  });

  Future<List<PropertyFloorPlan>> deleteFloorPlan(
    String propertyId,
    String floorPlanId,
  ) => _call(() async {
    final response = await _dio.delete<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/floor-plans/$floorPlanId',
    );
    return PropertyFloorPlan.listFromJson(response.data!['floorPlans']);
  });

  /// Updates since signing on a countersigned check-in, with the open draft.
  Future<AddendaWorkspace> addenda(String inspectionId) async {
    final data = await _read(
      '/api/v1/inspections/$inspectionId/addenda',
      'addenda:$inspectionId',
    );
    return AddendaWorkspace.fromJson(data as Map<String, dynamic>);
  }

  /// Opens the draft update, or returns the one already open.
  Future<String> startAddendum(String inspectionId) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/inspections/$inspectionId/addenda',
    );
    return response.data!['id'] as String;
  });

  Future<void> updateAddendum(
    String addendumId, {
    required String title,
    required String? reason,
    required String effectiveDate,
  }) => _call(() async {
    await _dio.patch(
      '/api/v1/addenda/$addendumId',
      data: {'title': title, 'reason': reason, 'effectiveDate': effectiveDate},
    );
  });

  Future<void> discardAddendum(String addendumId) => _call(() async {
    await _dio.delete('/api/v1/addenda/$addendumId');
  });

  Future<void> addAddendumEntry(String addendumId, Map<String, dynamic> body) =>
      _call(() async {
        await _dio.post('/api/v1/addenda/$addendumId/entries', data: body);
      });

  Future<void> updateAddendumEntry(
    String addendumId,
    String entryId,
    Map<String, dynamic> body,
  ) => _call(() async {
    await _dio.patch(
      '/api/v1/addenda/$addendumId/entries/$entryId',
      data: body,
    );
  });

  Future<void> deleteAddendumEntry(String addendumId, String entryId) =>
      _call(() async {
        await _dio.delete('/api/v1/addenda/$addendumId/entries/$entryId');
      });

  Future<void> deleteAddendumPhoto(String addendumId, String photoId) =>
      _call(() async {
        await _dio.delete('/api/v1/addenda/$addendumId/photos/$photoId');
      });

  Future<void> publishAddendum(String addendumId) => _call(() async {
    await _dio.post('/api/v1/addenda/$addendumId/publish');
  });

  Future<void> sign(
    String inspectionId,
    String stakeholderId,
    String imageData, {
    int round = 0,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/inspections/$inspectionId/signatures',
      data: {
        'stakeholderId': stakeholderId,
        'imageData': imageData,
        if (round != 0) 'round': round,
      },
    );
  });

  /// Emails the landlord or tenant the link to review and sign on their own phone.
  Future<void> emailSigningLink(String inspectionId, String stakeholderId) =>
      _call(() async {
        await _dio.post(
          '/api/v1/inspections/$inspectionId/signing-email',
          data: {'stakeholderId': stakeholderId},
        );
      });

  Future<String> share(String inspectionId) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/inspections/$inspectionId/share',
    );
    return response.data!['shareUrl'] as String;
  });

  Future<void> revokeShare(String inspectionId) => _call(() async {
    await _dio.delete('/api/v1/inspections/$inspectionId/share');
  });

  Future<List<Map<String, dynamic>>> moveOutTargets(String? agencyId) async {
    final result = await _get<List<dynamic>>(
      '/api/v1/move-out',
      queryParameters: {'agencyId': ?agencyId},
    );
    return result.data!.cast<Map<String, dynamic>>();
  }

  Future<String> saveTenancyMoveOut(String tenancyId, String clientId, Map<String,dynamic> visit) => _call(() async {
    final result = await _dio.post<Map<String,dynamic>>('/api/v1/move-out',
      data: {'tenancyId': tenancyId, 'clientId': clientId, 'moveOut': visit});
    return result.data!['id'] as String;
  });

  Future<String> startCheckOut(String inspectionId) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/inspections/$inspectionId/checkout',
    );
    return response.data!['id'] as String;
  });

  Future<Map<String, dynamic>> createOngoingTenancy(
    String propertyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/tenancies',
      data: body,
    );
    return response.data!;
  });

  Future<String> startTenancyInspection(
    String tenancyId, {
    required String kind,
    String? furnishingLevel,
    List<String>? rooms,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/$tenancyId/inspections',
      data: {
        'kind': kind,
        'furnishingLevel': ?furnishingLevel,
        'rooms': ?rooms,
      },
    );
    return response.data!['id'] as String;
  });

  Future<void> createFinding(
    String inspectionId,
    Map<String, dynamic> data, {
    String? ownerId,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/inspections/$inspectionId/findings',
      data: data,
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
  });

  Future<Map<String, dynamic>> findingPhotoDraft(
    String inspectionId,
    String draftId, {
    String? ownerId,
  }) async =>
      await _read(
            '/api/v1/inspections/$inspectionId/finding-photo-drafts/$draftId',
            'finding-photos-$inspectionId-$draftId',
            expectedOwnerId: ownerId,
          )
          as Map<String, dynamic>;

  Future<void> discardFindingPhotoDraft(
    String inspectionId,
    String draftId, {
    String? ownerId,
  }) => _call(() async {
    await _dio.delete(
      '/api/v1/inspections/$inspectionId/finding-photo-drafts/$draftId',
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
  });

  Future<void> deleteFinding(
    String inspectionId,
    String findingId, {
    String? ownerId,
  }) => _call(() async {
    await _dio.delete(
      '/api/v1/inspections/$inspectionId/findings/$findingId',
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
  });

  Future<void> updateFinding(
    String inspectionId,
    String findingId,
    Map<String, dynamic> data, {
    String? ownerId,
  }) => _call(() async {
    await _dio.patch(
      '/api/v1/inspections/$inspectionId/findings/$findingId',
      data: data,
      options: Options(extra: {'expectedOwnerId': ?ownerId}),
    );
  });

  Future<void> publishFindings(
    String inspectionId, {
    bool noFindings = false,
    String? confirmedDeposit,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/inspections/$inspectionId/findings/publish',
      data: {if (noFindings) 'noFindings': true, 'confirmedDeposit': ?confirmedDeposit},
    );
  });

  Future<Map<String, dynamic>> deletionRequest() async =>
      await _read('/api/v1/account/deletion-request', 'deletion-request')
          as Map<String, dynamic>;

  Future<void> requestDeletion() => _call(() async {
    await _dio.post('/api/v1/account/deletion-request');
  });

  /// Creates a standalone pre-lease property so an agent can market and stage it
  /// before any tenancy or check-in exists.
  Future<Map<String, dynamic>> createProperty({
    required String line1,
    required String postalCode,
    required String propertyType,
    String? unit,
    String? country,
    String? agencyId,
    String? landlordName,
    String? landlordEmail,
    int? bedrooms,
    int? bathrooms,
    int? areaSqft,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties',
      data: {
        'line1': line1,
        'unit': ?unit,
        'postalCode': postalCode,
        'propertyType': propertyType,
        'country': ?country,
        'agencyId': ?agencyId,
        'landlordName': ?landlordName,
        'landlordEmail': ?landlordEmail,
        'bedrooms': ?bedrooms,
        'bathrooms': ?bathrooms,
        'areaSqft': ?areaSqft,
      },
    );
    return response.data!;
  });

  /// Top-level Marketing Studio index: all marketable properties and monthly staging credits.
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async {
    final query = <String, String>{
      'agencyId': ?agencyId,
      if (personal) 'personal': 'true',
    };
    final path = Uri(
      path: '/api/v1/studio',
      queryParameters: query.isEmpty ? null : query,
    ).toString();
    final key = 'studio:${agencyId ?? (personal ? 'personal' : 'all')}';
    final data = await _read(path, key) as Map<String, dynamic>;
    return StudioOverview.fromJson(data);
  }

  Future<SupportOverview> supportOverview() async {
    final data = await _read('/api/v1/support', 'support:overview') as Map<String, dynamic>;
    return SupportOverview.fromJson(data);
  }

  Future<SupportOverview> sendSupportMessage({
    required String body,
    String? caseId,
    required String clientId,
    String source = 'mobile',
    String? locale,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/support/messages',
      data: {
        'body': body,
        'caseId': ?caseId,
        'clientId': clientId,
        'source': source,
        'locale': ?locale,
      },
    );
    return SupportOverview.fromJson(response.data!);
  });

  Future<PropertyListingWorkspace> propertyListing(String propertyId) async {
    final data = await _read(
      '/api/v1/properties/$propertyId/listing',
      'listing:$propertyId',
    ) as Map<String, dynamic>;
    return PropertyListingWorkspace.fromJson(data);
  }

  Future<PropertyListingWorkspace> savePropertyListing(
    String propertyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.put<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/listing',
      data: body,
    );
    return PropertyListingWorkspace.fromJson(response.data!);
  });

  /// Upserts property listing fields, including V2 compliance, floor level,
  /// authority confirmation, portal photo selection, and blast preferences.
  Future<PropertyListingWorkspace> upsertPropertyListing(
    String propertyId, {
    required String title,
    bool? published,
    bool? reopenClosed,
    String? listingType,
    int? askingPrice,
    int? bedrooms,
    int? bathrooms,
    int? areaSqft,
    String? furnishing,
    String? availableFrom,
    String? description,
    String? whatsappNumber,
    String? agentName,
    String? agentCea,
    String? agencyName,
    List<String>? featuredAssetIds,
    String? agencyLicence,
    String? agencyPhone,
    String? agencyAddress,
    String? floorLevel,
    bool? hideUnitNumber,
    bool? confirmExternalAuthority,
    List<String>? portalPhotoAssetIds,
    bool? allowStagedOnPortals,
    List<String>? preferredBlastChannels,
  }) => savePropertyListing(propertyId, {
    'published': ?published,
    'reopenClosed': ?reopenClosed,
    'listingType': ?listingType,
    'title': title,
    'askingPrice': ?askingPrice,
    'bedrooms': ?bedrooms,
    'bathrooms': ?bathrooms,
    'areaSqft': ?areaSqft,
    'furnishing': ?furnishing,
    'availableFrom': ?availableFrom,
    'description': ?description,
    'whatsappNumber': ?whatsappNumber,
    'agentName': ?agentName,
    'agentCea': ?agentCea,
    'agencyName': ?agencyName,
    'featuredAssetIds': ?featuredAssetIds,
    'agencyLicence': ?agencyLicence,
    'agencyPhone': ?agencyPhone,
    'agencyAddress': ?agencyAddress,
    'floorLevel': ?floorLevel,
    'hideUnitNumber': ?hideUnitNumber,
    'confirmExternalAuthority': ?confirmExternalAuthority,
    'portalPhotoAssetIds': ?portalPhotoAssetIds,
    'allowStagedOnPortals': ?allowStagedOnPortals,
    'preferredBlastChannels': ?preferredBlastChannels,
  });

  /// Updates the blast placement status for one channel on a property listing.
  Future<({ListingPlacement? placement, List<ListingPlacement> placements})>
  updateListingPlacement(
    String propertyId, {
    required String channelKey,
    required String status,
    String? externalUrl,
    bool includeExternalUrl = false,
    String? note,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/listing/placements',
      data: {
        'channelKey': channelKey,
        'status': status,
        if (includeExternalUrl || externalUrl != null)
          'externalUrl': externalUrl,
        'note': ?note,
      },
    );
    final data = response.data ?? const <String, dynamic>{};
    final placement = data['placement'] is Map<String, dynamic>
        ? ListingPlacement.fromJson(data['placement'] as Map<String, dynamic>)
        : null;
    final placements = ((data['placements'] as List<dynamic>?) ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(ListingPlacement.fromJson)
        .toList();
    return (placement: placement, placements: placements);
  });

  /// Stops marketing, unpublishes the listing, revokes co-broke grants, and
  /// withdraws supported social posts while flagging manual portal removals.
  Future<StopMarketingResult> stopListingMarketing(
    String propertyId, {
    required String reason,
    bool autoWithdrawSocial = true,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/listing/stop',
      data: {
        'reason': reason,
        'autoWithdrawSocial': autoWithdrawSocial,
      },
    );
    return StopMarketingResult.fromJson(response.data ?? const {});
  });

  /// Downloads a generated A4 PDF, 4:5 Bento JPEG, or 9:16 Story JPEG flyer.
  Future<Uint8List> downloadListingFlyer(
    String propertyId, {
    required String format,
    String mode = 'branded',
  }) => _call(() async {
    try {
      final response = await _dio.get<List<int>>(
        '/api/v1/properties/$propertyId/listing/flyer',
        queryParameters: {'format': format, 'mode': mode},
        options: Options(
          responseType: ResponseType.bytes,
          receiveTimeout: const Duration(seconds: 45),
        ),
      );
      return Uint8List.fromList(response.data ?? const <int>[]);
    } on DioException catch (error) {
      final raw = error.response?.data;
      if (raw is List<int> && raw.isNotEmpty) {
        try {
          final decoded = jsonDecode(utf8.decode(raw, allowMalformed: true));
          if (decoded is Map) {
            throw ApiFailure.fromDio(
              DioException(
                requestOptions: error.requestOptions,
                response: Response<dynamic>(
                  requestOptions: error.requestOptions,
                  statusCode: error.response?.statusCode,
                  statusMessage: error.response?.statusMessage,
                  headers: error.response?.headers,
                  data: decoded,
                ),
                type: error.type,
                error: error.error,
              ),
            );
          }
        } on FormatException {
          // Non-JSON byte payload; fall through to standard Dio error handling.
        }
      }
      rethrow;
    }
  });

  /// Auto-posts the listing to a connected official Telegram, Facebook, or Instagram channel.
  Future<SocialPublishResult> publishListingSocial(
    String propertyId, {
    required String socialChannelId,
    String? caption,
    String assetFormat = 'bento',
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/listing/publish-social',
      data: {
        'socialChannelId': socialChannelId,
        'caption': ?caption,
        'assetFormat': assetFormat,
      },
      options: Options(receiveTimeout: const Duration(seconds: 45)),
    );
    return SocialPublishResult.fromJson(response.data ?? const {});
  });

  /// Withdraws a published official social placement on Telegram, Facebook, or Instagram.
  Future<SocialWithdrawResult> withdrawListingSocial(
    String propertyId, {
    required String channelKey,
  }) => _call(() async {
    final response = await _dio.delete<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/listing/publish-social',
      data: {'channelKey': channelKey},
      options: Options(receiveTimeout: const Duration(seconds: 45)),
    );
    return SocialWithdrawResult.fromJson(response.data ?? const {});
  });

  /// Lists the signed-in agent's connected official social channels.
  Future<List<SocialChannelItem>> listSocialChannels() => _call(() async {
    final response = await _dio.get<Object>('/api/v1/social-channels');
    final raw = response.data;
    final list = raw is List
        ? raw
        : (raw is Map<String, dynamic>
              ? (raw['channels'] as List<dynamic>? ??
                    raw['socialChannels'] as List<dynamic>? ??
                    const [])
              : const []);
    return list
        .whereType<Map<String, dynamic>>()
        .map(SocialChannelItem.fromJson)
        .toList();
  });

  /// Connects a Telegram Channel, Facebook Page, or Instagram Pro channel.
  Future<SocialChannelItem> connectSocialChannel({
    required String provider,
    required String displayName,
    required String externalTargetId,
    required String token,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/social-channels',
      data: {
        'provider': provider,
        'displayName': displayName,
        'externalTargetId': externalTargetId,
        'token': token,
      },
    );
    final data = response.data ?? const <String, dynamic>{};
    final channelJson = data['channel'] is Map<String, dynamic>
        ? data['channel'] as Map<String, dynamic>
        : data;
    return SocialChannelItem.fromJson(channelJson);
  });

  /// Disconnects a previously saved social channel owned by the signed-in agent.
  Future<void> deleteSocialChannel(String id) => _call(() async {
    await _dio.delete<Object>('/api/v1/social-channels/$id');
  });

  /// Creates an authorised named co-broke card link for a partner agent.
  Future<CobrokeGrantItem> createCobrokeGrant(
    String propertyId, {
    required String cobrokeName,
    required String cobrokeCea,
    required String cobrokePhone,
    required String cobrokeAgencyName,
    required String cobrokeAgencyLicence,
    String? cobrokeAgencyPhone,
  }) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/listing/cobroke-grants',
      data: {
        'cobrokeName': cobrokeName,
        'cobrokeCea': cobrokeCea,
        'cobrokePhone': cobrokePhone,
        'cobrokeAgencyName': cobrokeAgencyName,
        'cobrokeAgencyLicence': cobrokeAgencyLicence,
        'cobrokeAgencyPhone': ?cobrokeAgencyPhone,
      },
    );
    final data = response.data ?? const <String, dynamic>{};
    final grantJson = data['grant'] is Map<String, dynamic>
        ? data['grant'] as Map<String, dynamic>
        : data;
    return CobrokeGrantItem.fromJson(grantJson);
  });

  /// Revokes a previously issued co-broke card link.
  Future<void> revokeCobrokeGrant(String propertyId, String grantId) =>
      _call(() async {
        await _dio.delete<Object>(
          '/api/v1/properties/$propertyId/listing/cobroke-grants',
          data: {'grantId': grantId},
        );
      });

  /// Generates a listing headline, description, and nearby MRT/schools/amenities for a property.
  Future<GeneratedListingCopyResult> generateListingCopy(
    String propertyId,
    Map<String, dynamic> body,
  ) => _call(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/v1/properties/$propertyId/listing/generate',
      data: body,
      options: Options(receiveTimeout: const Duration(seconds: 70)),
    );
    return GeneratedListingCopyResult.fromJson(response.data!);
  });

  /// Recalls an unsigned check-in or check-out, or reopens a 0-signature finished check-out.
  Future<void> recallOrReopenInspection(
    String inspectionId, {
    required int round,
  }) => _call(() async {
    await _dio.post(
      '/api/v1/inspections/$inspectionId/recall',
      data: {'round': round},
    );
  });

  /// Loads the signed-in agent's referral summary (`GET /api/v1/referrals`).
  /// Returns null only on 404 (older servers without the referrals endpoint) so
  /// unexpected server or parse failures surface cleanly to callers.
  Future<ReferralSummary?> fetchReferrals() async {
    try {
      final response = await _get<Map<String, dynamic>>(
        '/api/v1/referrals',
        expectedOwnerId: currentOwnerId,
      );
      final data = response.data;
      if (data == null) return null;
      final summary = ReferralSummary.fromJson(data);
      return summary.code.isEmpty ? null : summary;
    } on ApiFailure catch (error) {
      if (error.statusCode == 404) return null;
      rethrow;
    }
  }

  /// Claims an agent referral code (`POST /api/v1/referrals/claim`).
  Future<ReferralClaimResult> claimReferralCode(String code) =>
      _call(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/api/v1/referrals/claim',
          data: {'code': code.trim()},
        );
        return ReferralClaimResult.fromJson(response.data ?? const {});
      });
}

const _savedOnlyKey = #kiviloSavedOnly;
bool get _savedOnly => Zone.current[_savedOnlyKey] == true;

class _NothingSaved implements Exception {
  const _NothingSaved();
}

/// A screen's data: [stream] gives the saved copy (if any) and then the server's
/// answer; [fresh] completes with the server's answer alone. Every listener, such as
/// a screen's title and its body, first receives the latest value, then what follows.
class Loading<T> {
  Loading._() {
    fresh.ignore();
  }

  final _updates = StreamController<T>.broadcast(sync: true);
  final _fresh = Completer<T>();
  ({T value})? _latest;
  (Object, StackTrace)? _error;
  bool _done = false;

  T? get latest => _latest?.value;

  Future<T> get fresh => _fresh.future;

  late final Stream<T> stream = Stream<T>.multi((listener) {
    if (_latest case final latest?) listener.add(latest.value);
    if (_error case (final error, final stack)) listener.addError(error, stack);
    if (_done) {
      listener.close();
      return;
    }
    final subscription = _updates.stream.listen(
      listener.add,
      onError: listener.addError,
      onDone: listener.close,
    );
    listener.onCancel = subscription.cancel;
  });

  void _add(T value) {
    _latest = (value: value);
    _updates.add(value);
  }

  void _complete(T value) {
    _add(value);
    _fresh.complete(value);
    _done = true;
    unawaited(_updates.close());
  }

  void _fail(Object error, StackTrace stack) {
    _error = (error, stack);
    _latest = null;
    _updates.addError(error, stack);
    _fresh.completeError(error, stack);
    _done = true;
    unawaited(_updates.close());
  }
}
