import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:kivilo/models/supporting_documents.dart';
import 'package:kivilo/screens/move_out_screen.dart';
import 'package:kivilo/screens/supporting_documents_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/supporting_document_photos.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _DocsApi extends Api {
  _DocsApi({required this.role, required this.canUploadPriorReport})
    : super(
        attachAuth: false,
        cache: ReadCache(),
        dio: Dio(BaseOptions(baseUrl: 'https://kivilo.example')),
      );

  final String role;
  final bool canUploadPriorReport;

  @override
  String? get currentOwnerId => 'user-1';

  @override
  Future<SupportingDocuments> supportingDocuments(
    String tenancyId, {
    String? ownerId,
  }) async => SupportingDocuments.fromJson({
    'tenancyId': tenancyId,
    'propertyLabel': '18 Cairnhill Rise · #12-03',
    'tenantName': 'Priya Nair',
    'startDate': '2026-10-01T00:00:00Z',
    'endDate': '2028-09-30T00:00:00Z',
    'role': role,
    'canRequest': role == 'agent',
    'canUpload': role == 'tenant',
    'currentMinorRepairCap': '200',
    'country': 'SG',
    'currency': 'SGD',
    'agreement': {
      'requestId': 'req-ta',
      'files': [],
      'currentFileId': null,
      'canUpload': true,
      'canReview': role != 'tenant',
      'terms': null,
      'termsMatchCurrentFile': false,
    },
    'priorConditionReport': {
      'requestId': 'req-prior',
      'files': [
        {
          'id': 'file-prior-1',
          'clientId': 'c-prior-1',
          'fileName': 'Prior Check-In Report 2024.pdf',
          'mimeType': 'application/pdf',
          'byteSize': 350000,
          'submittedAt': '2026-10-02T04:00:00Z',
          'submittedBy': {'id': 'agent-1', 'name': 'Alex Tan'},
        },
      ],
      'currentFileId': 'file-prior-1',
      'canUpload': canUploadPriorReport,
    },
    'requests': [],
  });

  @override
  Future<List<Map<String, dynamic>>> moveOutTargets(String? agencyId) async => [
    {
      'id': 'tenancy-1',
      'address': '18 Cairnhill Rise · #12-03',
      'tenant': 'Priya Nair',
      'end': '2028-09-30',
      'baselineId': null,
      'checkOutId': null,
    },
  ];
}

class _StubPhotos extends SupportingDocumentPhotos {
  _StubPhotos(Api api) : super(api: api, tenancyId: 'tenancy-1');
  @override
  Future<void> recover() async {}
  @override
  Future<Map<String, List<PendingCapture>>> pending(
    Iterable<String> ids,
  ) async => {};
  @override
  Future<bool?> add(String requestId, ImageSource source) async => true;
}

class _MemoryCache extends ReadCache {
  final values = <String, Object?>{};
  @override
  String? get ownerId => 'user-1';
  @override
  Future<Object?> readForOwner(String owner, String key) async => values[key];
  @override
  Future<bool> writeForOwner(String owner, String key, Object? value) async {
    values[key] = value;
    return true;
  }

  @override
  Future<void> deleteForOwner(String owner, String key) async {
    values.remove(key);
  }
}

void main() {
  testWidgets('agent sees Uploaded condition report upload controls; tenant sees read-only file', (
    tester,
  ) async {
    final agentApi = _DocsApi(role: 'agent', canUploadPriorReport: true);
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: SupportingDocumentsScreen(
          tenancyId: 'tenancy-1',
          api: agentApi,
          photos: _StubPhotos(agentApi),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Uploaded condition report'), findsOneWidget);
    expect(find.text('Prior Check-In Report 2024.pdf'), findsOneWidget);
    expect(find.text('Upload PDF or image'), findsOneWidget);

    final tenantApi = _DocsApi(role: 'tenant', canUploadPriorReport: false);
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: SupportingDocumentsScreen(
          key: const ValueKey('tenant-docs'),
          tenancyId: 'tenancy-1',
          api: tenantApi,
          photos: _StubPhotos(tenantApi),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Uploaded condition report'), findsOneWidget);
    expect(find.text('Prior Check-In Report 2024.pdf'), findsOneWidget);
    expect(find.text('Upload PDF or image'), findsNothing);
  });

  testWidgets('MoveOutScreen surfaces prior condition report guidance when no Kivilo check-in exists', (
    tester,
  ) async {
    final api = _DocsApi(role: 'agent', canUploadPriorReport: true);
    final cache = _MemoryCache();
    final queue = CaptureQueue(NativeDatabase.memory());
    addTearDown(queue.close);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: MoveOutScreen(api: api, country: 'SG', cache: cache, queue: queue),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Uploaded condition report'), findsOneWidget);
  });
}
