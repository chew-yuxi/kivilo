import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/billing.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/batch_staging_composer_screen.dart';
import 'package:kivilo/screens/batch_staging_review_screen.dart';
import 'package:kivilo/screens/billing_screen.dart';
import 'package:kivilo/screens/branding_drawer.dart';
import 'package:kivilo/screens/listing_blast_section.dart';
import 'package:kivilo/screens/marketing_photos_screen.dart';
import 'package:kivilo/screens/move_out_screen.dart';
import 'package:kivilo/screens/new_inspection_screen.dart';
import 'package:kivilo/screens/new_property_screen.dart';
import 'package:kivilo/screens/photo_studio_editor_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/notification_route.dart';
import 'package:kivilo/services/store_billing.dart';
import 'package:kivilo/services/watermark_exporter.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_format.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/widgets/campaign_copy_kickoff_drawer.dart';

Future<Uint8List> _solidPng(int width, int height, Color color) async {
  final recorder = ui.PictureRecorder();
  final canvas = ui.Canvas(
    recorder,
    Rect.fromLTWH(0, 0, width.toDouble(), height.toDouble()),
  );
  canvas.drawRect(
    Rect.fromLTWH(0, 0, width.toDouble(), height.toDouble()),
    Paint()..color = color,
  );
  final image = await recorder.endRecording().toImage(width, height);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  return data!.buffer.asUint8List();
}

class _FakeStoreBilling extends StoreBilling {
  @override
  String get provider => 'apple';

  @override
  String get storeName => 'App Store';

  @override
  bool get busy => false;

  @override
  String? get errorMessage => null;

  @override
  String? get message => null;

  @override
  Stream<void> get planChanges => const Stream<void>.empty();

  @override
  Future<StoreBillingStatus> status(String workspace) async =>
      const StoreBillingStatus(
        products: [],
        canPurchase: true,
        canManageBilling: true,
        seats: 1,
        seatsNeeded: 1,
        activeProperties: 1,
        limit: 5,
        pro: false,
      );

  @override
  Future<List<ProductDetails>> products(List<StorePlanProduct> catalog) async =>
      const [];

  @override
  Future<void> purchase({
    required String agencyId,
    required ProductDetails product,
  }) async {}

  @override
  Future<void> restore({bool quiet = false}) async {}
}

class _FakeMarketingApi extends Api {
  _FakeMarketingApi({
    this.canOpenMarketing = true,
    List<MarketingAsset>? initial,
    List<MarketingStagingJob>? initialJobs,
    this.overview,
    this.uploadRoomResult = 'Living room',
    this.onUploadRequest,
    this.roomDetectionResult,
    this.stagingUsage,
    this.agencyBranding = const AgentBranding(
      agencyName: 'Harbour Homes',
      ceaRegistration: 'R012345A',
      phone: '+65 9123 4567',
    ),
    this.listingWorkspace,
    this.failUploadSeqs = const {},
    this.uploadDetections = const {},
    this.stageError,
    this.renameError,
    this.asyncBatchMode = false,
  }) : assets = List<MarketingAsset>.from(initial ?? const []),
       stagingJobs = List<MarketingStagingJob>.from(initialJobs ?? const []),
       super(attachAuth: false);

  final bool canOpenMarketing;
  final List<MarketingAsset> assets;
  final List<MarketingStagingJob> stagingJobs;
  final StudioOverview? overview;
  final String uploadRoomResult;
  final Future<void> Function(int index)? onUploadRequest;
  final RoomDetection? roomDetectionResult;
  StagingUsage? stagingUsage;
  AgentBranding? agencyBranding;
  PropertyListingWorkspace? listingWorkspace;
  final Set<int> failUploadSeqs;
  final Map<int, RoomDetection> uploadDetections;
  Object? stageError;
  Object? renameError;
  bool asyncBatchMode;
  Future<MarketingStagingBatchResult> Function(
    List<BatchStagingItem> items,
    String quality,
  )?
  onStageBatch;
  final List<String> enhancedIds = [];
  final List<(String, String, String)> stagedCalls = [];
  final List<(String, String, String, String?, double?, double?)>
  stagedAdjustmentCalls = [];
  final List<(List<String>, String, String)> batchStageCalls = [];
  final List<(List<BatchStagingItem>, String)> batchStageItemCalls = [];
  final List<(String, String?)> renamedCalls = [];
  final List<String> deletedIds = [];
  final List<String> detectCalls = [];
  final List<String> uploadRoomRequests = [];
  final List<Map<String, dynamic>> savedListingPayloads = [];
  final List<Map<String, dynamic>> generatedCopyPayloads = [];
  int marketingAssetsCalls = 0;
  int _uploadSeq = 0;
  int _batchSeq = 0;
  int _jobSeq = 0;
  int activeUploads = 0;
  int maxConcurrentUploads = 0;

  @override
  Future<String?> workspacePreference() async => 'personal';

  @override
  Future<AgencyIndex> agencies() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const AgencyIndex(agencies: [], invitations: []);
  }

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return overview ??
        const StudioOverview(
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 0,
            limit: 1,
            remaining: 1,
            plan: 'FREE',
            isTrial: true,
          ),
          origin: 'https://my.kivilo.app',
          properties: [],
        );
  }

  @override
  Future<UserProfile> me() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const UserProfile(
      id: 'agent-1',
      name: 'Rachel Tan',
      roles: ['AGENT'],
    );
  }

  @override
  Future<PropertyOverview> propertyOverview(String id) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return PropertyOverview(
      id: id,
      address: '12 Marina Way #18-04',
      line1: '12 Marina Way',
      unit: '#18-04',
      postalCode: '018978',
      propertyType: 'PRIVATE_NON_LANDED',
      state: 'ACTIVE',
      stage: 'RUNNING',
      stageLabel: 'Tenancy running',
      canOpenTimeline: true,
      canOpenMarketing: canOpenMarketing,
      terms: const [
        PropertyTerm(
          tenancyId: 'ten-1',
          startDate: '2026-06-01T00:00:00Z',
          endDate: '2028-05-31T00:00:00Z',
          tenant: 'Maya Tan',
          landlord: 'David Lim',
          agencyName: 'Harbour Homes',
          canOpenDocuments: true,
          reports: [
            PropertyReport(
              id: 'insp-1',
              kind: 'CHECK_IN',
              status: 'COMPLETED',
              createdAt: '2026-06-01T00:00:00Z',
            ),
          ],
        ),
      ],
    );
  }

  @override
  Future<MarketingWorkspace> marketingAssets(String propertyId) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    marketingAssetsCalls++;
    final sorted = List<MarketingAsset>.of(assets);
    final indexMap = {for (var i = 0; i < sorted.length; i++) sorted[i]: i};
    sorted.sort((a, b) {
      final bySort = a.sortOrder.compareTo(b.sortOrder);
      return bySort != 0 ? bySort : indexMap[a]!.compareTo(indexMap[b]!);
    });
    return MarketingWorkspace(
      propertyId: propertyId,
      propertyAddress: '12 Marina Way #18-04',
      country: 'SG',
      stagingEnabled: true,
      stagingUsage: stagingUsage,
      assets: List.unmodifiable(sorted),
      stagingJobs: List.unmodifiable(stagingJobs),
      branding: agencyBranding,
      hasListingDescription:
          listingWorkspace?.listing.description?.trim().isNotEmpty == true,
      listingType: listingWorkspace?.listing.listingType ?? 'RENT',
      listingAskingPrice: listingWorkspace?.listing.askingPrice,
    );
  }

  @override
  Future<AgentBranding?> saveBranding(Map<String, dynamic> body) async {
    final saved = AgentBranding(
      agencyName: body['agencyName'] as String? ?? '',
      agencyLicence: body['agencyLicence'] as String?,
      ceaRegistration: body['ceaRegistration'] as String?,
      phone: body['phone'] as String?,
    );
    agencyBranding = saved;
    return saved;
  }

  @override
  Future<PropertyListingWorkspace> propertyListing(String propertyId) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return listingWorkspace ??
        PropertyListingWorkspace(
          propertyId: propertyId,
          propertyAddress: '12 Marina Way #18-04',
          country: 'SG',
          currency: 'SGD',
          listing: const PropertyListingInfo(
            published: false,
            listingType: 'RENT',
            title: '12 Marina Way #18-04',
          ),
          channels: const [],
          analytics: const ListingAnalytics(),
          enquiries: const [],
        );
  }

  @override
  Future<PropertyListingWorkspace> savePropertyListing(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    savedListingPayloads.add(body);
    final current = listingWorkspace ?? await propertyListing(propertyId);
    final published = body['published'] as bool? ?? current.listing.published;
    final nextListing = PropertyListingInfo(
      id: current.listing.id ?? 'lst-1',
      slug: current.listing.slug ?? 'marina-way',
      published: published,
      listingType:
          body['listingType'] as String? ?? current.listing.listingType,
      title: body['title'] as String? ?? current.listing.title,
      askingPrice: body['askingPrice'] as int?,
      bedrooms: body['bedrooms'] as int?,
      bathrooms: body['bathrooms'] as int?,
      areaSqft: body['areaSqft'] as int?,
      furnishing: body['furnishing'] as String?,
      availableFrom: body['availableFrom'] as String?,
      description: body['description'] as String?,
      whatsappNumber: body['whatsappNumber'] as String?,
      agentName: body['agentName'] as String?,
      agentCea: body['agentCea'] as String?,
      agencyName: body['agencyName'] as String?,
      publicUrl: published ? 'https://my.kivilo.app/l/marina-way' : null,
    );
    listingWorkspace = PropertyListingWorkspace(
      propertyId: propertyId,
      propertyAddress: current.propertyAddress,
      country: current.country,
      currency: current.currency,
      listing: nextListing,
      channels: current.channels,
      analytics: current.analytics,
      enquiries: current.enquiries,
    );
    return listingWorkspace!;
  }

  @override
  Future<GeneratedListingCopyResult> generateListingCopy(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    generatedCopyPayloads.add(body);
    const headline = '2BR Condominium at Marina One (For Rent)';
    const description =
        'Bright 2-bedroom unit near Marina Bay MRT.\n\nNearby MRT / Transit:\n- Marina Bay MRT (NS27/CE2/TE20), 4 min walk (340 m)\n\nSchools Nearby:\n- Cantonment Primary School (within 2 km, 1.5 km)';
    if (body['saveDraft'] == true) {
      final current = listingWorkspace ?? await propertyListing(propertyId);
      listingWorkspace = PropertyListingWorkspace(
        propertyId: propertyId,
        propertyAddress: current.propertyAddress,
        country: current.country,
        currency: current.currency,
        listing: PropertyListingInfo(
          id: current.listing.id ?? 'lst-draft',
          slug: current.listing.slug,
          published: current.listing.published,
          listingType:
              body['listingType'] as String? ?? current.listing.listingType,
          title: headline,
          askingPrice:
              body['askingPrice'] as int? ?? current.listing.askingPrice,
          bedrooms: current.listing.bedrooms,
          bathrooms: current.listing.bathrooms,
          areaSqft: current.listing.areaSqft,
          description: description,
        ),
        channels: current.channels,
        analytics: current.analytics,
        enquiries: current.enquiries,
      );
    }
    return const GeneratedListingCopyResult(
      headline: headline,
      description: description,
      summary: 'Bright 2-bedroom unit near Marina Bay MRT.',
      mrt: ['Marina Bay MRT (NS27/CE2/TE20), 4 min walk (340 m)'],
      schools: ['Cantonment Primary School (within 2 km, 1.5 km)'],
      verified: true,
      sources: ['OneMap Search', 'OneMap Walking Route', 'MOE Schools'],
      savedDraft: true,
    );
  }

  @override
  Future<MarketingAsset> enhanceMarketingAsset(
    String propertyId,
    String assetId,
  ) async {
    enhancedIds.add(assetId);
    final created = MarketingAsset(
      id: 'enh-${assets.length + 1}',
      propertyId: propertyId,
      roomLabel: 'Living room',
      variant: 'ENHANCED',
      sourceAssetId: assetId,
      mimeType: 'image/jpeg',
      sortOrder: 0,
      createdAt: '2026-12-02T00:01:00Z',
      url: 'mem://enhanced',
      posterUrl: 'mem://enhanced',
    );
    assets.add(created);
    return created;
  }

  @override
  Future<MarketingAsset> stageMarketingAsset(
    String propertyId,
    String assetId, {
    required String style,
    String quality = 'STANDARD',
    String? adjustmentNote,
    double? focusX,
    double? focusY,
  }) async {
    final err = stageError;
    if (err != null) {
      throw err;
    }
    stagedCalls.add((assetId, style, quality));
    stagedAdjustmentCalls.add((
      assetId,
      style,
      quality,
      adjustmentNote,
      focusX,
      focusY,
    ));
    final target = assets.where((a) => a.id == assetId).firstOrNull;
    final resolvedSourceId = target?.sourceAssetId ?? assetId;
    final created = MarketingAsset(
      id: 'stg-${assets.length + 1}',
      propertyId: propertyId,
      roomLabel: target?.roomLabel ?? 'Living room',
      variant: 'STAGED',
      stagingStyle: style,
      qualityTier: quality,
      creditsCost: marketingQualityCreditCost(quality),
      sourceAssetId: resolvedSourceId,
      mimeType: 'image/jpeg',
      sortOrder: target?.sortOrder ?? 0,
      createdAt: '2026-12-02T00:02:00Z',
      url: 'mem://staged',
      posterUrl: 'mem://staged',
    );
    assets.add(created);
    return created;
  }

  @override
  Future<MarketingStagingBatchResult> stageMarketingBatch(
    String propertyId, {
    List<String> assetIds = const [],
    String? style,
    List<BatchStagingItem>? items,
    String quality = 'STANDARD',
  }) async {
    final err = stageError;
    if (err != null) {
      throw err;
    }
    final effectiveItems =
        items ??
        [
          for (final id in assetIds)
            BatchStagingItem(assetId: id, style: style ?? 'MODERN_CONDO'),
        ];
    if (onStageBatch != null) {
      return onStageBatch!(effectiveItems, quality);
    }
    batchStageItemCalls.add((List.of(effectiveItems), quality));
    batchStageCalls.add((
      [for (final i in effectiveItems) i.assetId],
      effectiveItems.isNotEmpty
          ? effectiveItems.first.style
          : (style ?? 'MODERN_CONDO'),
      quality,
    ));
    _batchSeq++;
    final batchId = 'batch-$_batchSeq';
    final costPerShot = marketingQualityCreditCost(quality);
    final createdJobs = <MarketingStagingJob>[];
    for (final item in effectiveItems) {
      _jobSeq++;
      final jobId = 'job-$_jobSeq';
      if (asyncBatchMode) {
        final job = MarketingStagingJob(
          id: jobId,
          batchId: batchId,
          sourceAssetId: item.assetId,
          style: item.style,
          qualityTier: quality,
          creditsCost: costPerShot,
          status: 'QUEUED',
          createdAt: '2026-12-05T00:00:00Z',
        );
        stagingJobs.add(job);
        createdJobs.add(job);
      } else {
        stagedCalls.add((item.assetId, item.style, quality));
        final source = assets.where((a) => a.id == item.assetId).firstOrNull;
        final created = MarketingAsset(
          id: 'stg-${assets.length + 1}',
          propertyId: propertyId,
          roomLabel: source?.roomLabel ?? 'Living room',
          variant: 'STAGED',
          stagingStyle: item.style,
          qualityTier: quality,
          creditsCost: costPerShot,
          sourceAssetId: item.assetId,
          mimeType: 'image/jpeg',
          sortOrder: source?.sortOrder ?? 0,
          createdAt: '2026-12-02T00:02:00Z',
          url: 'mem://staged',
          posterUrl: 'mem://staged',
        );
        assets.add(created);
        createdJobs.add(
          MarketingStagingJob(
            id: jobId,
            batchId: batchId,
            sourceAssetId: item.assetId,
            style: item.style,
            qualityTier: quality,
            creditsCost: costPerShot,
            status: 'COMPLETED',
            resultAssetId: created.id,
            createdAt: '2026-12-05T00:00:00Z',
            completedAt: '2026-12-05T00:00:05Z',
          ),
        );
      }
    }
    final usage = stagingUsage;
    if (usage != null && !usage.unlimited) {
      final totalSpent = effectiveItems.length * costPerShot;
      stagingUsage = StagingUsage(
        used: usage.used + totalSpent,
        limit: usage.limit,
        remaining: math.max(0, usage.remaining - totalSpent),
        plan: usage.plan,
        isTrial: usage.isTrial,
        unlimited: usage.unlimited,
      );
    }
    return MarketingStagingBatchResult(
      batchId: batchId,
      jobs: createdJobs,
      stagingUsage: stagingUsage,
    );
  }

  @override
  Future<MarketingAsset> updateMarketingAsset(
    String propertyId,
    String assetId, {
    String? roomLabel,
    int? sortOrder,
  }) async {
    if (renameError != null) {
      throw renameError!;
    }
    renamedCalls.add((assetId, roomLabel));
    MarketingAsset? updated;
    if (roomLabel != null) {
      for (var i = 0; i < assets.length; i++) {
        final item = assets[i];
        if (item.id == assetId || item.sourceAssetId == assetId) {
          final next = MarketingAsset(
            id: item.id,
            propertyId: item.propertyId,
            roomLabel: roomLabel,
            variant: item.variant,
            stagingStyle: item.stagingStyle,
            sourceAssetId: item.sourceAssetId,
            mimeType: item.mimeType,
            sortOrder: item.sortOrder,
            createdAt: item.createdAt,
            url: item.url,
            posterUrl: item.posterUrl,
          );
          assets[i] = next;
          if (item.id == assetId) updated = next;
        }
      }
    }
    return updated ?? assets.firstWhere((item) => item.id == assetId);
  }

  @override
  Future<void> deleteMarketingAsset(String propertyId, String assetId) async {
    deletedIds.add(assetId);
    assets.removeWhere((item) => item.id == assetId);
  }

  @override
  Future<RoomDetection> detectMarketingRoom(
    String propertyId,
    String assetId,
  ) async {
    detectCalls.add(assetId);
    return roomDetectionResult ??
        const RoomDetection(
          label: 'Room',
          suggestedLabel: 'Room',
          confidence: 'low',
          alternatives: ['Bedroom', 'Living room', 'Study'],
        );
  }

  @override
  Future<MarketingUploadTarget> requestMarketingUpload(
    String propertyId, {
    required String mimeType,
    String? roomLabel,
  }) async {
    final seq = _uploadSeq++;
    activeUploads++;
    maxConcurrentUploads = math.max(maxConcurrentUploads, activeUploads);
    if (roomLabel != null) uploadRoomRequests.add(roomLabel);
    if (onUploadRequest != null) {
      await onUploadRequest!(seq);
    }
    if (failUploadSeqs.contains(seq)) {
      activeUploads--;
      throw const ApiFailure('Simulated upload failure', 500);
    }
    return MarketingUploadTarget(
      assetId: 'up-$seq',
      storagePath: 'marketing/$propertyId/up-$seq.jpg',
      signedUrl: 'https://upload.local/up-$seq',
    );
  }

  @override
  Future<void> uploadBytesToSignedUrl(
    String signedUrl,
    Uint8List bytes,
    String mimeType,
  ) async {}

  @override
  Future<MarketingAsset> registerMarketingAsset(
    String propertyId, {
    required String assetId,
    required String storagePath,
    required String mimeType,
    required String roomLabel,
    int? sortOrder,
  }) async {
    activeUploads--;
    final seq = int.tryParse(assetId.replaceFirst('up-', '')) ?? -1;
    final det = uploadDetections[seq];
    final created = MarketingAsset(
      id: assetId,
      propertyId: propertyId,
      roomLabel: det != null
          ? det.label
          : roomLabel == marketingAutoRoomLabel
          ? uploadRoomResult
          : roomLabel,
      variant: 'ORIGINAL',
      mimeType: mimeType,
      sortOrder: sortOrder ?? assets.length,
      createdAt: '2026-12-02T00:05:00Z',
      url: 'mem://orig',
      posterUrl: 'mem://orig',
      width: 900,
      height: 1200,
      roomDetection: det,
    );
    assets.add(created);
    return created;
  }
}

class _CreatingStudioApi extends _FakeMarketingApi {
  _CreatingStudioApi({super.overview});
  final createdProperties = <String>[];

  @override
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
  }) async {
    createdProperties.add(line1);
    return {'id': 'prop-new', 'address': line1};
  }
}

class _FakePicker extends ImagePicker {
  _FakePicker(this.files);
  final List<XFile> files;

  @override
  Future<XFile?> pickImage({
    required ImageSource source,
    double? maxWidth,
    double? maxHeight,
    int? imageQuality,
    CameraDevice preferredCameraDevice = CameraDevice.rear,
    bool requestFullMetadata = true,
  }) async => files.isEmpty ? null : files.first;

  @override
  Future<List<XFile>> pickMultiImage({
    double? maxWidth,
    double? maxHeight,
    int? imageQuality,
    int? limit,
    bool requestFullMetadata = true,
  }) async => files;
}

void main() {
  testWidgets('WatermarkExporter composites branding and mandatory staged pill', (
    tester,
  ) async {
    final baseBytes = (await tester.runAsync(
      () => _solidPng(640, 480, const Color(0xFFE5E7EB)),
    ))!;
    Uint8List? savedBytes;
    String? savedName;

    final out = (await tester.runAsync(
      () => WatermarkExporter.exportAndSave(
        photoBytes: baseBytes,
        options: const WatermarkOptions(
          agentName: 'Rachel Tan',
          branding: AgentBranding(
            agencyName: 'Harbour Homes',
            ceaRegistration: 'R012345A',
            phone: '+65 9123 4567',
          ),
          country: 'SG',
          placement: WatermarkPlacement.bottomRight,
          opacity: 0.9,
          isVirtuallyStaged: true,
        ),
        saver: (bytes, {required name}) async {
          savedBytes = bytes;
          savedName = name;
        },
      ),
    ))!;

    expect(savedBytes, isNotNull);
    expect(savedName, startsWith('Kivilo-Marketing-'));
    // Valid JPEG magic bytes (FF D8 FF)
    expect(out[0], 0xFF);
    expect(out[1], 0xD8);
    expect(out[2], 0xFF);

    final decoded = img.decodeJpg(out)!;
    expect(decoded.width, 640);
    expect(decoded.height, 480);

    // Bottom-right region must have dark pill pixels painted over the light grey base.
    var darkPixels = 0;
    for (var y = 400; y < 475; y++) {
      for (var x = 440; x < 630; x++) {
        final pixel = decoded.getPixel(x, y);
        if (pixel.r < 90 && pixel.g < 90 && pixel.b < 90) darkPixels++;
      }
    }
    expect(darkPixels, greaterThan(400));
  });

  testWidgets('PropertyScreen links to Marketing photos only when authorized', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: PropertyScreen(
          propertyId: 'prop-1',
          api: _FakeMarketingApi(canOpenMarketing: true),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView), const Offset(0, -350));
    await tester.pumpAndSettle();
    expect(find.text('Marketing photos'), findsOneWidget);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: PropertyScreen(
          key: const ValueKey('unauthorized'),
          propertyId: 'prop-1',
          api: _FakeMarketingApi(canOpenMarketing: false),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView), const Offset(0, -350));
    await tester.pumpAndSettle();
    expect(find.text('Marketing photos'), findsNothing);
  });

  testWidgets(
    'MarketingPhotosScreen supports enhance, virtual staging, compare slider and watermark export',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final origBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFF9CA3AF)),
      ))!;
      final enhBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFD1D5DB)),
      ))!;
      final stagedBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFFDE68A)),
      ))!;
      final memMap = <String, Uint8List>{
        'mem://orig': origBytes,
        'mem://enhanced': enhBytes,
        'mem://staged': stagedBytes,
      };
      final api = _FakeMarketingApi(
        initial: const [
          MarketingAsset(
            id: 'orig-1',
            propertyId: 'prop-1',
            roomLabel: 'Living room',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 0,
            createdAt: '2026-12-02T00:00:00Z',
            url: 'mem://orig',
            posterUrl: 'mem://orig',
          ),
        ],
      );

      Uint8List? exported;
      WatermarkOptions? usedOptions;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            imageProviderBuilder: (url) => MemoryImage(memMap[url]!),
            bytesLoader: (url) async => memMap[url]!,
            watermarkComposer: (bytes, options) async {
              usedOptions = options;
              return Uint8List.fromList([0xFF, 0xD8, 0xFF, ...bytes.take(16)]);
            },
            photoSaver: (bytes, {required name}) async {
              exported = bytes;
            },
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pumpAndSettle();

      expect(find.text('Marketing photos'), findsOneWidget);
      expect(find.text('Photos'), findsOneWidget);
      expect(find.text('Listing'), findsOneWidget);
      expect(find.text('Living room'), findsWidgets);

      // Tap gallery tile to launch the full-screen darkroom editor
      await tester.tap(find.text('Original').first);
      await tester.pumpAndSettle();
      expect(find.byType(PhotoStudioEditorScreen), findsOneWidget);

      // Tap Lighting (Free HDR polish)
      await tester.tap(find.text('Lighting'));
      await tester.pumpAndSettle();
      expect(api.enhancedIds, ['orig-1']);

      // Before / After comparison viewer should now be visible in the editor
      expect(find.byType(BeforeAfterComparisonViewer), findsOneWidget);

      // Tap Stage room -> opens style + quality drawer -> select HD (2K) & confirm
      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();
      expect(find.text('Virtual staging'), findsOneWidget);
      expect(find.text('Render quality'), findsOneWidget);
      expect(find.text('HD (2K)'), findsOneWidget);
      expect(find.text('Blue sky & twilight'), findsOneWidget);
      expect(
        find.textContaining('Best for balconies & exteriors'),
        findsOneWidget,
      );
      await tester.tap(find.text('HD (2K)'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Stage room (2 credits)'),
      );
      await tester.pumpAndSettle();
      expect(api.stagedCalls, [('orig-1', 'MODERN_CONDO', 'STUDIO_HD')]);

      // Tap room label in darkroom header to rename room
      await tester.tap(find.text('Living room').first);
      await tester.pumpAndSettle();
      expect(find.text('Room label'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Bedroom'));
      await tester.pumpAndSettle();
      expect(api.renamedCalls, [('orig-1', 'Bedroom')]);
      expect(find.text('Bedroom'), findsOneWidget);

      // Open Export watermark drawer for the staged copy from the editor dock
      await tester.tap(find.text('Export'));
      await tester.pumpAndSettle();

      // Mandatory CEA disclosure notice is displayed in the export drawer
      expect(find.textContaining('Virtually staged'), findsWidgets);
      expect(find.textContaining('CEA compliance'), findsOneWidget);

      // Save watermarked copy
      await tester.tap(find.widgetWithText(OutlinedButton, 'Save'));
      await tester.pumpAndSettle();
      expect(exported, isNotNull);
      expect(exported![0], 0xFF);
      expect(exported![1], 0xD8);
      expect(usedOptions?.isVirtuallyStaged, isTrue);
      expect(usedOptions?.branding?.agencyName, 'Harbour Homes');
      expect(usedOptions?.branding?.ceaRegistration, 'R012345A');
    },
  );

  testWidgets('NewPropertyScreen lets agent pick goal and uses Team wording', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: NewPropertyScreen(
          api: _FakeMarketingApi(),
          agencies: const [
            AgencySummary(
              id: 'ag-1',
              name: 'Harbour Homes',
              role: 'OWNER',
              memberCount: 3,
            ),
          ],
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Are you working with a team?'), findsOneWidget);
    await tester.tap(find.text('Harbour Homes'));
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    expect(find.text('What are you doing today?'), findsOneWidget);
    expect(find.text('Market & stage a unit'), findsOneWidget);
    expect(find.text('Start a check-in'), findsOneWidget);
    expect(find.text('Just save property'), findsOneWidget);

    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    expect(find.text('Create & add photos'), findsOneWidget);

    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Start a check-in'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    expect(find.text('Do you already have the Tenancy Agreement?'), findsOneWidget);
    await tester.tap(find.text('Not yet, enter manually'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Street address'),
      '8 Scotts Road',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Postal code'),
      '228238',
    );
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    expect(find.text('Create & start check-in'), findsOneWidget);
  });

  testWidgets(
    'StudioScreen Campaign Hub hides bare properties, shows interactive showcase and campaign picker',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final demoBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFE5E7EB)),
      ))!;

      final api = _FakeMarketingApi(
        overview: const StudioOverview(
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 0,
            limit: 1,
            remaining: 1,
            plan: 'FREE',
            isTrial: true,
          ),
          origin: 'https://my.kivilo.app',
          properties: [
            StudioPropertyCard(
              id: 'bare-prop',
              address: '99 Bare Unit #02-01',
              country: 'SG',
              currency: 'SGD',
              propertyType: 'PRIVATE_NON_LANDED',
              hasTenancy: true,
              totalPhotos: 0,
              originalCount: 0,
              enhancedCount: 0,
              stagedCount: 0,
            ),
            StudioPropertyCard(
              id: 'active-prop',
              address: '12 Marina Way #18-04',
              country: 'SG',
              currency: 'SGD',
              propertyType: 'PRIVATE_NON_LANDED',
              hasTenancy: false,
              totalPhotos: 4,
              originalCount: 4,
              enhancedCount: 1,
              stagedCount: 0,
              listing: PropertyListingSummary(
                id: 'lst-1',
                slug: 'marina-way',
                published: true,
                listingType: 'RENT',
                views: 42,
                enquiries: 5,
              ),
            ),
          ],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(
            api: api,
            autoShowWalkthrough: false,
            demoImageProviderBuilder: (_) => MemoryImage(demoBytes),
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pumpAndSettle();

      // Credit badge + Campaign Hub shown without walkthrough overlay or bare units.
      expect(find.text('1 free staging credit left, HDR free'), findsOneWidget);
      expect(find.text('See demo'), findsNothing);
      expect(find.text('Preview 4-room walkthrough'), findsNothing);
      expect(find.text('12 Marina Way #18-04'), findsOneWidget);
      expect(find.text('42'), findsOneWidget);
      expect(find.text('5'), findsOneWidget);
      expect(find.text('99 Bare Unit #02-01'), findsNothing);

      // Open New campaign picker from the sticky bottom CTA.
      await tester.tap(find.text('New campaign'));
      await tester.pumpAndSettle();
      expect(find.text('Start a marketing campaign'), findsOneWidget);
      expect(find.text('Add new property'), findsOneWidget);
      expect(find.text('99 Bare Unit #02-01'), findsOneWidget);
    },
  );

  test('capitalizeRoomName capitalizes lowercase room names cleanly', () {
    expect(capitalizeRoomName('living room'), 'Living Room');
    expect(capitalizeRoomName('master bedroom 2'), 'Master Bedroom 2');
    expect(capitalizeRoomName('living and dining'), 'Living and Dining');
    expect(capitalizeRoomName('TV room'), 'TV room');
    expect(capitalizeRoomName('Master bathroom'), 'Master bathroom');
  });

  test('aspectRatioForAsset clamps dimensions and resolves fallbacks', () {
    const portrait = MarketingAsset(
      id: 'p1',
      propertyId: 'prop-1',
      roomLabel: 'Bedroom',
      variant: 'ORIGINAL',
      mimeType: 'image/jpeg',
      sortOrder: 0,
      createdAt: '2026-12-02T00:00:00Z',
      url: 'mem://p1',
      width: 900,
      height: 1200,
    );
    const ultraTall = MarketingAsset(
      id: 'p2',
      propertyId: 'prop-1',
      roomLabel: 'Bedroom',
      variant: 'ORIGINAL',
      mimeType: 'image/jpeg',
      sortOrder: 1,
      createdAt: '2026-12-02T00:00:00Z',
      url: 'mem://p2',
      width: 900,
      height: 1600,
    );
    const ultraWide = MarketingAsset(
      id: 'p3',
      propertyId: 'prop-1',
      roomLabel: 'Living',
      variant: 'ORIGINAL',
      mimeType: 'image/jpeg',
      sortOrder: 2,
      createdAt: '2026-12-02T00:00:00Z',
      url: 'mem://p3',
      width: 2400,
      height: 1000,
    );
    const missingDims = MarketingAsset(
      id: 'v1',
      propertyId: 'prop-1',
      roomLabel: 'Bedroom',
      variant: 'STAGED',
      mimeType: 'image/jpeg',
      sortOrder: 0,
      createdAt: '2026-12-02T00:00:00Z',
      url: 'mem://v1',
    );

    expect(aspectRatioForAsset(portrait), closeTo(0.75, 0.001));
    expect(aspectRatioForAsset(ultraTall), closeTo(0.62, 0.001));
    expect(aspectRatioForAsset(ultraWide), closeTo(1.8, 0.001));
    expect(
      aspectRatioForAsset(missingDims, fallback: portrait),
      closeTo(0.75, 0.001),
    );
    expect(aspectRatioForAsset(missingDims), closeTo(4 / 3, 0.001));
  });

  testWidgets(
    'Portrait 3:4 assets fit darkroom split, full zoom view, and watermark sheet on 800x600 without overflow',
    (tester) async {
      tester.view.physicalSize = const Size(800, 600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final portraitBytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      const orig = MarketingAsset(
        id: 'orig-p',
        propertyId: 'prop-1',
        roomLabel: 'Master bedroom',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig-p',
        posterUrl: 'mem://orig-p',
        width: 900,
        height: 1200,
      );
      const staged = MarketingAsset(
        id: 'stg-p',
        propertyId: 'prop-1',
        roomLabel: 'Master bedroom',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        sourceAssetId: 'orig-p',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:01:00Z',
        url: 'mem://stg-p',
        posterUrl: 'mem://stg-p',
      );
      final api = _FakeMarketingApi(initial: const [orig, staged]);
      final workspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        assets: const [orig, staged],
        branding: const AgentBranding(agencyName: 'Harbour Homes'),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: workspace,
            groups: buildStudioPhotoGroups(workspace.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(portraitBytes),
            bytesFor: (_) async => portraitBytes,
            onWorkspaceChanged: () async => workspace,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      final viewerBox = tester.getSize(
        find.byType(BeforeAfterComparisonViewer),
      );
      // Rendered comparison viewer must fit portrait 3:4 inside 800x600 without cropping to 4:3.
      expect(viewerBox.height, greaterThan(viewerBox.width));

      // Switch to Full view and verify InteractiveViewer canvas also fits portrait 3:4 cleanly.
      await tester.tap(find.text('Full'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final fullBox = tester.getSize(find.byType(InteractiveViewer));
      expect(fullBox.height, greaterThan(fullBox.width));
      expect(fullBox.width / fullBox.height, closeTo(0.75, 0.02));

      // Open Export drawer and verify bounded portrait preview (<= 280px height).
      await tester.tap(find.text('Export'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final sheetPreview = tester.getSize(
        find.descendant(
          of: find.byType(MarketingWatermarkSheet),
          matching: find.byType(AspectRatio),
        ),
      );
      expect(sheetPreview.height, lessThanOrEqualTo(280.1));
      expect(sheetPreview.width / sheetPreview.height, closeTo(0.75, 0.02));
    },
  );

  testWidgets(
    'Duplicate HDR jumps to existing look and Stage AI shows Created badge and Regenerate style CTA',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFF9CA3AF)),
      ))!;
      const orig = MarketingAsset(
        id: 'orig-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig',
      );
      const hdr = MarketingAsset(
        id: 'enh-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ENHANCED',
        sourceAssetId: 'orig-1',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:01:00Z',
        url: 'mem://enh',
      );
      const staged = MarketingAsset(
        id: 'stg-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        sourceAssetId: 'orig-1',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:02:00Z',
        url: 'mem://stg',
      );
      final api = _FakeMarketingApi(initial: const [orig, hdr, staged]);
      final workspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        assets: const [orig, hdr, staged],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: workspace,
            groups: buildStudioPhotoGroups(workspace.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(bytes),
            bytesFor: (_) async => bytes,
            onWorkspaceChanged: () async => workspace,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Tapping Lighting when HDR already exists jumps to HDR without calling enhance API.
      await tester.tap(find.text('Lighting'));
      await tester.pumpAndSettle();
      expect(api.enhancedIds, isEmpty);
      expect(find.text('Showing existing HDR look'), findsOneWidget);
      expect(find.byType(BeforeAfterComparisonViewer), findsOneWidget);

      // Opening Stage room shows Created badge on Modern condo and Regenerate (+1 credit) CTA.
      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();
      expect(find.text('Created'), findsOneWidget);
      expect(
        find.widgetWithText(FilledButton, 'Regenerate (+1 credit)'),
        findsOneWidget,
      );
      expect(
        find.textContaining(
          'Creates a new copy alongside your existing Modern condo look.',
        ),
        findsOneWidget,
      );

      // Switching to an uncreated style restores Stage room CTA.
      await tester.tap(find.text('Japandi'));
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(FilledButton, 'Stage room (1 credit)'),
        findsOneWidget,
      );

      // Switching back to Modern condo restores Regenerate (+1 credit) and allows staging.
      await tester.tap(
        find.descendant(
          of: find.byType(KiviloDrawer),
          matching: find.text('Modern condo'),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Regenerate (+1 credit)'),
      );
      await tester.pumpAndSettle();
      expect(api.stagedCalls, [('orig-1', 'MODERN_CONDO', 'STANDARD')]);
    },
  );

  testWidgets(
    'Darkroom top bar supports Prev/Next on narrow 320px screens, Split/Full toggle, and hold-to-peek Original',
    (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final origBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFF9CA3AF)),
      ))!;
      final stagedBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFFDE68A)),
      ))!;
      final memMap = <String, Uint8List>{
        'mem://orig1': origBytes,
        'mem://stg1': stagedBytes,
        'mem://orig2': origBytes,
      };
      const assets = [
        MarketingAsset(
          id: 'orig-1',
          propertyId: 'prop-1',
          roomLabel: 'Master Bedroom Facing Marina Bay',
          variant: 'ORIGINAL',
          mimeType: 'image/jpeg',
          sortOrder: 0,
          createdAt: '2026-12-02T00:00:00Z',
          url: 'mem://orig1',
        ),
        MarketingAsset(
          id: 'stg-1',
          propertyId: 'prop-1',
          roomLabel: 'Master Bedroom Facing Marina Bay',
          variant: 'STAGED',
          stagingStyle: 'MODERN_CONDO',
          sourceAssetId: 'orig-1',
          mimeType: 'image/jpeg',
          sortOrder: 0,
          createdAt: '2026-12-02T00:01:00Z',
          url: 'mem://stg1',
        ),
        MarketingAsset(
          id: 'orig-2',
          propertyId: 'prop-1',
          roomLabel: 'Kitchen',
          variant: 'ORIGINAL',
          mimeType: 'image/jpeg',
          sortOrder: 1,
          createdAt: '2026-12-02T00:02:00Z',
          url: 'mem://orig2',
        ),
      ];
      final api = _FakeMarketingApi(initial: assets);
      final workspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        assets: assets,
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: workspace,
            groups: buildStudioPhotoGroups(assets),
            initialIndex: 0,
            api: api,
            imageFor: (url) => MemoryImage(memMap[url]!),
            bytesFor: (url) async => memMap[url]!,
            onWorkspaceChanged: () async => workspace,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      expect(find.byTooltip('Previous shot'), findsOneWidget);
      expect(find.byTooltip('Next shot'), findsOneWidget);
      expect(find.text('Split'), findsOneWidget);
      expect(find.text('Full'), findsOneWidget);
      expect(find.text('Shot 1 of 2'), findsOneWidget);

      // Switch to Full view and verify hold-to-peek Original.
      await tester.tap(find.text('Full'));
      await tester.pumpAndSettle();
      expect(find.text('Hold to peek original'), findsOneWidget);
      expect(find.text('Virtually staged'), findsOneWidget);

      final center = tester.getCenter(find.byType(InteractiveViewer));
      final gesture = await tester.startGesture(center);
      await tester.pump(const Duration(milliseconds: 600));
      expect(find.text('Original (holding)'), findsOneWidget);
      expect(find.text('Hold to peek original'), findsNothing);
      final holdingImage = tester.widget<Image>(
        find.descendant(
          of: find.byType(InteractiveViewer),
          matching: find.byType(Image),
        ),
      );
      expect((holdingImage.image as MemoryImage).bytes, equals(origBytes));

      await gesture.up();
      await tester.pumpAndSettle();
      expect(find.text('Original (holding)'), findsNothing);
      expect(find.text('Hold to peek original'), findsOneWidget);
      expect(find.text('Virtually staged'), findsOneWidget);

      // Previous shot wraps around from Shot 1 to Shot 2, and Next wraps back.
      await tester.tap(find.byTooltip('Previous shot'));
      await tester.pumpAndSettle();
      expect(find.text('Shot 2 of 2'), findsOneWidget);
      expect(find.text('Kitchen'), findsOneWidget);

      await tester.tap(find.byTooltip('Next shot'));
      await tester.pumpAndSettle();
      expect(find.text('Shot 1 of 2'), findsOneWidget);
    },
  );

  testWidgets(
    'PhotoStudioEditorScreen renders wide flat Split/Full toggle and aspect-matched filmstrip outlines',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final pOrig = (await tester.runAsync(
        () => _solidPng(90, 120, const Color(0xFF475569)),
      ))!;
      final pStg = (await tester.runAsync(
        () => _solidPng(90, 120, const Color(0xFFF8FAFC)),
      ))!;
      final lOrig = (await tester.runAsync(
        () => _solidPng(160, 90, const Color(0xFF334155)),
      ))!;
      final lStg = (await tester.runAsync(
        () => _solidPng(160, 90, const Color(0xFFE2E8F0)),
      ))!;
      final memMap = <String, Uint8List>{
        'mem://po': pOrig,
        'mem://ps': pStg,
        'mem://lo': lOrig,
        'mem://ls': lStg,
      };
      final assets = [
        const MarketingAsset(
          id: 'orig-p',
          propertyId: 'prop-1',
          roomLabel: 'Living room',
          variant: 'ORIGINAL',
          mimeType: 'image/jpeg',
          width: 900,
          height: 1200,
          sortOrder: 0,
          createdAt: '2026-12-04T00:00:00Z',
          url: 'mem://po',
        ),
        const MarketingAsset(
          id: 'stg-p',
          propertyId: 'prop-1',
          roomLabel: 'Living room',
          variant: 'STAGED',
          stagingStyle: 'MODERN_CONDO',
          sourceAssetId: 'orig-p',
          mimeType: 'image/jpeg',
          width: 900,
          height: 1200,
          sortOrder: 0,
          createdAt: '2026-12-04T00:01:00Z',
          url: 'mem://ps',
        ),
        const MarketingAsset(
          id: 'orig-l',
          propertyId: 'prop-1',
          roomLabel: 'Kitchen',
          variant: 'ORIGINAL',
          mimeType: 'image/jpeg',
          width: 1280,
          height: 720,
          sortOrder: 1,
          createdAt: '2026-12-04T00:02:00Z',
          url: 'mem://lo',
        ),
        const MarketingAsset(
          id: 'stg-l',
          propertyId: 'prop-1',
          roomLabel: 'Kitchen',
          variant: 'STAGED',
          stagingStyle: 'JAPANDI',
          sourceAssetId: 'orig-l',
          mimeType: 'image/jpeg',
          width: 1280,
          height: 720,
          sortOrder: 1,
          createdAt: '2026-12-04T00:03:00Z',
          url: 'mem://ls',
        ),
      ];
      final api = _FakeMarketingApi(initial: assets);
      final workspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '38 Cairnhill Rise #12-04',
        country: 'SG',
        stagingEnabled: true,
        assets: assets,
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: workspace,
            groups: buildStudioPhotoGroups(assets),
            initialIndex: 0,
            api: api,
            imageFor: (url) => MemoryImage(memMap[url]!),
            bytesFor: (url) async => memMap[url]!,
            onWorkspaceChanged: () async => workspace,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      final splitHit = find.ancestor(
        of: find.text('Split'),
        matching: find.byType(InkWell),
      );
      final fullHit = find.ancestor(
        of: find.text('Full'),
        matching: find.byType(InkWell),
      );
      expect(tester.getSize(splitHit).width, greaterThanOrEqualTo(95));
      expect(tester.getSize(fullHit).width, greaterThanOrEqualTo(95));

      final trackFinder = find.ancestor(
        of: splitHit,
        matching: find.byWidgetPredicate(
          (w) =>
              w is DecoratedBox &&
              w.decoration is BoxDecoration &&
              (w.decoration as BoxDecoration).color == const Color(0xFF1A1B20),
        ),
      );
      expect(trackFinder, findsOneWidget);
      expect(tester.getSize(trackFinder).width, greaterThanOrEqualTo(200));

      final filmstrip = find.byType(ListView);
      final portraitFrames = find.descendant(
        of: filmstrip,
        matching: find.byType(ClipRRect),
      );
      final portraitOuters = find.descendant(
        of: filmstrip,
        matching: find.byType(AnimatedContainer),
      );
      expect(portraitFrames, findsNWidgets(2));
      expect(portraitOuters, findsNWidgets(2));

      final pInnerSize = tester.getSize(portraitFrames.first);
      final pOuterSize = tester.getSize(portraitOuters.first);
      expect(pInnerSize.height, greaterThan(pInnerSize.width));
      expect(pOuterSize.width, greaterThan(pInnerSize.width));
      expect(pOuterSize.height, greaterThan(pInnerSize.height));

      await tester.tap(find.byTooltip('Next shot'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      final landscapeFrames = find.descendant(
        of: filmstrip,
        matching: find.byType(ClipRRect),
      );
      final landscapeOuters = find.descendant(
        of: filmstrip,
        matching: find.byType(AnimatedContainer),
      );
      final lInnerSize = tester.getSize(landscapeFrames.first);
      final lOuterSize = tester.getSize(landscapeOuters.first);
      expect(lInnerSize.width, greaterThan(lInnerSize.height));
      expect(lOuterSize.width, greaterThan(lInnerSize.width));
      expect(lOuterSize.height, greaterThan(lInnerSize.height));
    },
  );

  testWidgets(
    'Multi-photo upload runs 4 concurrent workers inside Drop & Go composer and stages batch',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final completers = List.generate(6, (_) => Completer<void>());
      final api = _FakeMarketingApi(
        uploadRoomResult: 'Living room',
        onUploadRequest: (idx) => completers[idx].future,
      );
      final picker = _FakePicker([
        for (var i = 0; i < 6; i++)
          XFile.fromData(bytes, name: 'photo_$i.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            picker: picker,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      await tester.tap(find.text('Add photos'));
      await tester.pumpAndSettle();

      // 4 workers start concurrently while Drop & Go composer is already open.
      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);
      expect(api.maxConcurrentUploads, 4);
      expect(api.activeUploads, 4);
      expect(find.textContaining('Uploading 1 of 6...'), findsOneWidget);

      completers[1].complete();
      await tester.pump();
      await tester.pump();
      expect(find.textContaining('Uploading 2 of 6...'), findsOneWidget);

      completers[0].complete();
      await tester.pump();
      await tester.pump();
      expect(api.maxConcurrentUploads, 4);

      for (var i = 2; i < 6; i++) {
        completers[i].complete();
        await tester.pump();
        await tester.pump();
      }
      await tester.pumpAndSettle();

      expect(api.uploadRoomRequests, List.filled(6, marketingAutoRoomLabel));
      expect(find.byType(PhotoStudioEditorScreen), findsNothing);
      expect(find.text('Batch virtual staging'), findsOneWidget);

      await tester.tap(find.widgetWithText(FilledButton, 'Stage 6 photos'));
      await tester.pumpAndSettle();
      expect(api.batchStageCalls.length, 1);
      expect(api.batchStageCalls.single.$1, [
        'up-0',
        'up-1',
        'up-2',
        'up-3',
        'up-4',
        'up-5',
      ]);
    },
  );

  testWidgets(
    'Auto-detect upload fallback shows Confirm room strip and suppresses duplicate Tap Room hint when backend returns Room',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeMarketingApi(uploadRoomResult: 'Room');
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'photo_0.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            picker: picker,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      await tester.tap(find.text('Add photos'));
      await tester.pumpAndSettle();

      expect(find.byType(PhotoStudioEditorScreen), findsOneWidget);
      expect(find.text('Confirm room:'), findsOneWidget);
      expect(find.text('Tap Room above to set the room name'), findsNothing);
    },
  );

  testWidgets(
    'WatermarkOptions clean mode, composeAndShare, sheet Share + toggle, and batch Save all work cleanly',
    (tester) async {
      // 1. WatermarkOptions(includeBranding: false, isVirtuallyStaged: false) returns raw bytes.
      final rawBytes = (await tester.runAsync(
        () => _solidPng(640, 480, const Color(0xFFE5E7EB)),
      ))!;
      final passthrough = (await tester.runAsync(
        () => WatermarkExporter.compose(
          rawBytes,
          const WatermarkOptions(
            agentName: 'Rachel Tan',
            branding: AgentBranding(agencyName: 'Harbour Homes'),
            includeBranding: false,
            isVirtuallyStaged: false,
          ),
        ),
      ))!;
      expect(identical(passthrough, rawBytes), isTrue);

      // 2. WatermarkOptions(includeBranding: false, isVirtuallyStaged: true) omits branding
      //    while keeping the mandatory CEA Virtually staged pill.
      final stagedClean = (await tester.runAsync(
        () => WatermarkExporter.compose(
          rawBytes,
          const WatermarkOptions(
            agentName: 'Rachel Tan',
            branding: AgentBranding(agencyName: 'Harbour Homes'),
            placement: WatermarkPlacement.bottomLeft,
            includeBranding: false,
            isVirtuallyStaged: true,
          ),
        ),
      ))!;
      final decodedClean = img.decodeJpg(stagedClean)!;
      var bottomLeftDark = 0;
      for (var y = 400; y < 475; y++) {
        for (var x = 10; x < 180; x++) {
          final pixel = decodedClean.getPixel(x, y);
          if (pixel.r < 90 && pixel.g < 90 && pixel.b < 90) bottomLeftDark++;
        }
      }
      expect(bottomLeftDark, 0);
      var bottomRightDark = 0;
      for (var y = 400; y < 475; y++) {
        for (var x = 440; x < 630; x++) {
          final pixel = decodedClean.getPixel(x, y);
          if (pixel.r < 90 && pixel.g < 90 && pixel.b < 90) bottomRightDark++;
        }
      }
      expect(bottomRightDark, greaterThan(400));

      // 3. WatermarkExporter.composeAndShare delegates to PhotoSharer.
      Uint8List? sharedDirectly;
      String? sharedName;
      await tester.runAsync(
        () => WatermarkExporter.composeAndShare(
          photoBytes: rawBytes,
          options: const WatermarkOptions(
            includeBranding: false,
            isVirtuallyStaged: true,
          ),
          text: 'Living room',
          sharer: (bytes, {required name, text}) async {
            sharedDirectly = bytes;
            sharedName = name;
          },
        ),
      );
      expect(sharedDirectly, isNotNull);
      expect(sharedName, startsWith('Kivilo-Marketing-'));

      // 4. MarketingWatermarkSheet on narrow 320px screen: toggle off watermark & Share.
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final smallBytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFFFDE68A)),
      ))!;
      const stagedAsset = MarketingAsset(
        id: 'stg-sheet',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://stg',
        width: 900,
        height: 1200,
      );
      const origAsset = MarketingAsset(
        id: 'orig-kitchen',
        propertyId: 'prop-1',
        roomLabel: 'Kitchen',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 1,
        createdAt: '2026-12-02T00:01:00Z',
        url: 'mem://orig',
        width: 400,
        height: 300,
      );

      String? sharedSheetText;
      WatermarkOptions? sharedOptions;
      Uint8List? sharedSheetBytes;
      final savedAll = <String>[];
      final recordedAllOptions = <WatermarkOptions>[];
      final batchGate = Completer<void>();
      var loaderCalls = 0;

      final api = _FakeMarketingApi(initial: const [stagedAsset, origAsset]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            imageProviderBuilder: (_) => MemoryImage(smallBytes),
            bytesLoader: (url) async {
              loaderCalls++;
              if (loaderCalls == 2) {
                await batchGate.future;
              }
              return smallBytes;
            },
            watermarkComposer: (bytes, options) async {
              recordedAllOptions.add(options);
              return Uint8List.fromList([0xFF, 0xD8, 0xFF, ...bytes.take(8)]);
            },
            photoSaver: (bytes, {required name}) async {
              savedAll.add(name);
            },
            photoSharer: (bytes, {required name, text}) async {
              sharedSheetBytes = bytes;
              sharedSheetText = text;
              sharedOptions = recordedAllOptions.last;
            },
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      // Batch Save all opens confirm sheet, shows live progress and saves clean copies.
      expect(find.text('Save all'), findsOneWidget);
      await tester.tap(find.text('Save all'));
      await tester.pumpAndSettle();
      expect(find.text('Include branding watermark'), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, 'Save 2 photos'));
      await tester.pump();
      await tester.pump();
      expect(find.text('Saving 2/2...'), findsOneWidget);

      batchGate.complete();
      await tester.pumpAndSettle();
      expect(savedAll.length, 2);
      expect(recordedAllOptions.length, 2);
      expect(
        recordedAllOptions.every((o) => o.includeBranding == false),
        isTrue,
      );
      expect(recordedAllOptions[0].isVirtuallyStaged, isTrue);
      expect(recordedAllOptions[1].isVirtuallyStaged, isFalse);
      expect(find.text('Saved 2 photos'), findsOneWidget);

      // Open editor -> Export drawer -> toggle off watermark -> Share.
      await tester.tap(find.text('Staged').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Export'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      expect(find.text('Export watermarked photo'), findsOneWidget);
      expect(find.text('Include branding watermark'), findsOneWidget);
      expect(find.text('Watermark placement'), findsOneWidget);
      expect(find.text('Opacity'), findsOneWidget);

      await tester.ensureVisible(find.text('Include branding watermark'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Include branding watermark'));
      await tester.pumpAndSettle();
      expect(find.text('Export photo'), findsOneWidget);
      expect(find.text('Watermark placement'), findsNothing);
      expect(find.text('Opacity'), findsNothing);
      expect(find.textContaining('Virtually staged'), findsWidgets);

      await tester.tap(find.widgetWithText(FilledButton, 'Share'));
      await tester.pumpAndSettle();
      expect(sharedSheetBytes, isNotNull);
      expect(sharedSheetText, '12 Marina Way #18-04, Living room');
      expect(sharedOptions?.includeBranding, isFalse);
      expect(sharedOptions?.isVirtuallyStaged, isTrue);
    },
  );

  testWidgets(
    'Confirm room quick-pick strip renames uncertain Room shots in 1 tap',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final smallBytes = (await tester.runAsync(
        () => _solidPng(120, 160, const Color(0xFF9CA3AF)),
      ))!;

      const roomAsset = MarketingAsset(
        id: 'orig-uncertain',
        propertyId: 'prop-1',
        roomLabel: 'Room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig-uncertain',
        width: 900,
        height: 1200,
        roomDetection: RoomDetection(
          label: 'Room',
          suggestedLabel: 'Bedroom',
          confidence: 'low',
          alternatives: ['Bedroom', 'Study', 'Living room'],
        ),
      );
      final api = _FakeMarketingApi(initial: const [roomAsset]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: MarketingWorkspace(
              propertyId: 'prop-1',
              propertyAddress: '12 Marina Way #18-04',
              country: 'SG',
              stagingEnabled: true,
              assets: List.of(api.assets),
              stagingUsage: const StagingUsage(
                used: 0,
                limit: 60,
                remaining: 60,
                plan: 'PRO',
                isTrial: false,
                unlimited: true,
              ),
            ),
            groups: buildStudioPhotoGroups(api.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(smallBytes),
            bytesFor: (_) async => smallBytes,
            onWorkspaceChanged: () => api.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Confirm room:'), findsOneWidget);
      expect(find.text('Bedroom'), findsOneWidget);
      expect(find.text('Study'), findsOneWidget);

      await tester.tap(find.text('Bedroom'));
      await tester.pumpAndSettle();

      expect(api.renamedCalls, [('orig-uncertain', 'Bedroom')]);
      expect(find.text('Bedroom'), findsOneWidget);
      expect(find.text('Confirm room:'), findsNothing);
    },
  );

  testWidgets(
    'Stage AI drawer warns on high-confidence room mismatch and switches in 1 tap',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final smallBytes = (await tester.runAsync(
        () => _solidPng(120, 160, const Color(0xFF9CA3AF)),
      ))!;

      const mislabeledAsset = MarketingAsset(
        id: 'orig-mismatch',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig-mismatch',
        width: 900,
        height: 1200,
      );
      final api = _FakeMarketingApi(
        initial: const [mislabeledAsset],
        roomDetectionResult: const RoomDetection(
          label: 'Master bedroom',
          suggestedLabel: 'Master bedroom',
          confidence: 'high',
          alternatives: ['Master bedroom', 'Bedroom', 'Living room'],
          mismatch: true,
          currentLabel: 'Living room',
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: MarketingWorkspace(
              propertyId: 'prop-1',
              propertyAddress: '12 Marina Way #18-04',
              country: 'SG',
              stagingEnabled: true,
              assets: List.of(api.assets),
              stagingUsage: const StagingUsage(
                used: 0,
                limit: 60,
                remaining: 60,
                plan: 'PRO',
                isTrial: false,
                unlimited: true,
              ),
            ),
            groups: buildStudioPhotoGroups(api.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(smallBytes),
            bytesFor: (_) async => smallBytes,
            onWorkspaceChanged: () => api.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();

      expect(api.detectCalls, ['orig-mismatch']);
      expect(
        find.text('This looks like a Master bedroom (labeled Living room).'),
        findsOneWidget,
      );
      expect(find.text('Switch to Master bedroom'), findsOneWidget);

      await tester.tap(find.text('Switch to Master bedroom'));
      await tester.pumpAndSettle();

      expect(api.renamedCalls, [('orig-mismatch', 'Master bedroom')]);
      expect(find.text('Switch to Master bedroom'), findsNothing);
      expect(find.text('Master bedroom'), findsOneWidget);
    },
  );

  testWidgets(
    'StudioScreen starts a check-out on the property it just created',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _CreatingStudioApi(
        overview: const StudioOverview(
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 0,
            limit: 1,
            remaining: 1,
            plan: 'FREE',
            isTrial: true,
          ),
          origin: 'https://my.kivilo.app',
          properties: [
            StudioPropertyCard(
              id: 'active-prop',
              address: '12 Marina Way #18-04',
              country: 'SG',
              currency: 'SGD',
              propertyType: 'PRIVATE_NON_LANDED',
              hasTenancy: false,
              totalPhotos: 4,
              originalCount: 4,
              enhancedCount: 0,
              stagedCount: 0,
            ),
          ],
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(api: api, autoShowWalkthrough: false),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('New campaign'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Add new property'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Start a check-out'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Not yet, enter manually'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Street address'),
        '8 Scotts Road',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Postal code'),
        '228238',
      );
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Create & start check-out'));
      await tester.pumpAndSettle();

      final checkOut = tester.widget<MoveOutScreen>(find.byType(MoveOutScreen));
      expect(api.createdProperties, ['8 Scotts Road']);
      expect(checkOut.propertyId, 'prop-new');
      expect(checkOut.postalCode, '228238');
      expect(checkOut.propertyType, 'PRIVATE_NON_LANDED');
      Navigator.of(tester.element(find.byType(MoveOutScreen))).pop();
      await tester.pumpAndSettle();
      await tester.pump(const Duration(milliseconds: 1));
    },
  );

  testWidgets(
    'StudioScreen starts a check-in with the rooms entered for the new property',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _CreatingStudioApi();
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(api: api, autoShowWalkthrough: false),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Try on your own photo (1 free)'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Start a check-in'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Not yet, enter manually'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Street address'),
        '8 Scotts Road',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Postal code'),
        '228238',
      );
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const ValueKey('unit-beds')), '3');
      await tester.enterText(find.byKey(const ValueKey('unit-baths')), '2');
      await tester.tap(find.text('Create & start check-in'));
      await tester.pumpAndSettle();

      final checkIn = tester.widget<NewInspectionScreen>(
        find.byType(NewInspectionScreen),
      );
      expect(checkIn.initialProperty?.id, 'prop-new');
      expect(checkIn.initialBedrooms, 3);
      expect(checkIn.initialBathrooms, 2);
    },
  );

  testWidgets(
    'StudioScreen uses unified empty card, opens 4-room walkthrough drawer, and shows billing guidance',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final demoBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFE5E7EB)),
      ))!;

      final emptyApi = _FakeMarketingApi(
        overview: const StudioOverview(
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 1,
            limit: 1,
            remaining: 0,
            plan: 'FREE',
            isTrial: true,
          ),
          origin: 'https://my.kivilo.app',
          properties: [],
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(
            api: emptyApi,
            autoShowWalkthrough: false,
            demoImageProviderBuilder: (_) => MemoryImage(demoBytes),
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();

      // No awkward top-right toggle button and no fixed bottom New campaign bar on empty screen.
      expect(find.text('See demo'), findsNothing);
      expect(find.text('Hide demo'), findsNothing);
      expect(find.text('New campaign'), findsNothing);
      expect(
        find.text('Turn empty or cluttered rooms into leased listings'),
        findsOneWidget,
      );

      // Without StoreBilling, the trial-used banner is informational only (no chevron, no scavenger-hunt SnackBar).
      expect(find.byIcon(Icons.chevron_right), findsNothing);
      await tester.tap(
        find.text('Free staging trial used, upgrade to Pro (100/mo)'),
      );
      await tester.pumpAndSettle();
      expect(
        find.text(
          'To upgrade to Pro, tap your initials on the main screen, then Account, then your plan.',
        ),
        findsNothing,
      );

      // Opening the walkthrough pop-up drawer displays all 4 original SG room chips.
      final previewFinder = find.text('Preview 4-room walkthrough');
      await tester.ensureVisible(previewFinder);
      await tester.pumpAndSettle();
      await tester.tap(previewFinder);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byType(BeforeAfterComparisonViewer), findsOneWidget);
      expect(find.text('Stage & brighten in 10 seconds'), findsOneWidget);
      expect(find.text('Master bedroom'), findsOneWidget);
      expect(find.text('Living room'), findsOneWidget);
      expect(find.text('Kitchen'), findsOneWidget);
      expect(find.text('Service yard'), findsOneWidget);
      expect(find.text('Japandi staged'), findsOneWidget);
      await tester.ensureVisible(find.text('Kitchen'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Kitchen'));
      await tester.pumpAndSettle();
      expect(find.text('Decluttered'), findsOneWidget);
    },
  );

  testWidgets(
    'StudioScreen opens BillingScreen from trial-used banner when StoreBilling provided',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final demoBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFE5E7EB)),
      ))!;
      final emptyApi = _FakeMarketingApi(
        overview: const StudioOverview(
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 1,
            limit: 1,
            remaining: 0,
            plan: 'FREE',
            isTrial: true,
          ),
          origin: 'https://my.kivilo.app',
          properties: [],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(
            api: emptyApi,
            billing: _FakeStoreBilling(),
            demoImageProviderBuilder: (_) => MemoryImage(demoBytes),
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();
      await tester.tap(
        find.text('Free staging trial used, upgrade to Pro (100/mo)'),
      );
      await tester.pumpAndSettle();
      expect(find.byType(BillingScreen), findsOneWidget);
    },
  );

  testWidgets(
    'StudioScreen hides zero performance strip, searches >6 properties in drawer, and opens Listing shortcut',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final demoBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFE5E7EB)),
      ))!;

      final manyProps = [
        const StudioPropertyCard(
          id: 'live-prop',
          address: '10 Orchard Green',
          country: 'SG',
          currency: 'SGD',
          propertyType: 'PRIVATE_NON_LANDED',
          hasTenancy: false,
          totalPhotos: 1,
          originalCount: 1,
          enhancedCount: 0,
          stagedCount: 0,
          listing: PropertyListingSummary(
            id: 'lst-live',
            slug: 'orchard-green',
            published: true,
            listingType: 'RENT',
            views: 0,
            enquiries: 0,
          ),
        ),
        for (var i = 1; i <= 7; i++)
          StudioPropertyCard(
            id: 'bare-$i',
            address: '$i Marina View',
            country: 'SG',
            currency: 'SGD',
            propertyType: 'PRIVATE_NON_LANDED',
            hasTenancy: false,
            totalPhotos: 0,
            originalCount: 0,
            enhancedCount: 0,
            stagedCount: 0,
          ),
      ];
      final hubApi = _FakeMarketingApi(
        overview: StudioOverview(
          stagingEnabled: true,
          stagingUsage: const StagingUsage(
            used: 0,
            limit: 1,
            remaining: 1,
            plan: 'FREE',
            isTrial: true,
          ),
          origin: 'https://my.kivilo.app',
          properties: manyProps,
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(
            api: hubApi,
            demoImageProviderBuilder: (_) => MemoryImage(demoBytes),
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();

      // Performance strip is hidden when totalStaged == 0 && totalViews == 0 && totalLeads == 0.
      expect(find.text('Listing views'), findsNothing);
      expect(find.text('Staged photos'), findsNothing);

      // Open New campaign drawer and verify search filters >6 properties.
      await tester.tap(find.text('New campaign'));
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(TextField, 'Search properties'),
        findsOneWidget,
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Search properties'),
        '5 Marina',
      );
      await tester.pumpAndSettle();
      expect(find.text('5 Marina View'), findsOneWidget);
      expect(find.text('1 Marina View'), findsNothing);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();

      // Quick Listing action on live campaign opens MarketingPhotosScreen directly on Listing & blast tab.
      await tester.scrollUntilVisible(
        find.text('Listing'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Listing'));
      await tester.pumpAndSettle();
      expect(find.text('Listing'), findsOneWidget);
      await tester.tap(find.text('Listing'));
      await tester.pumpAndSettle();
      expect(find.byType(MarketingPhotosScreen), findsOneWidget);
      expect(find.byType(ListingBlastSection), findsOneWidget);
    },
  );

  testWidgets(
    'notificationScreen deep-links LISTING_ENQUIRY path to MarketingPhotosScreen tab 1',
    (tester) async {
      final api = _FakeMarketingApi();
      final screen = await notificationScreen(
        '/properties/prop-42/marketing',
        api,
      );
      expect(screen, isA<MarketingPhotosScreen>());
      final marketing = screen! as MarketingPhotosScreen;
      expect(marketing.propertyId, 'prop-42');
      expect(marketing.initialTab, 1);
    },
  );

  testWidgets(
    'ListingBlastSection parses commas/currency, validates areaSqft, gates copy buttons on published, supports Available from and unsaved edits warning',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _FakeMarketingApi(
        listingWorkspace: const PropertyListingWorkspace(
          propertyId: 'prop-1',
          propertyAddress: '12 Marina Way #18-04',
          country: 'SG',
          currency: 'SGD',
          listing: PropertyListingInfo(
            id: 'lst-1',
            slug: 'marina-way',
            published: false,
            listingType: 'RENT',
            title: 'Marina Bay 2BR',
            askingPrice: 6800,
          ),
          channels: [
            ListingChannel(
              key: 'propertyguru',
              label: 'PropertyGuru',
              trackedUrl: 'https://my.kivilo.app/l/marina-way?src=pg',
              portalCopy: 'Marina Bay 2BR\n12 Marina Way #18-04',
            ),
          ],
          analytics: ListingAnalytics(totalViews: 15, enquiriesCount: 2),
          enquiries: [],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-1', api: api),
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();

      // Draft with slug keeps Analytics visible, shows publish notice, and hides copy buttons.
      expect(find.text('Analytics'), findsOneWidget);
      expect(
        find.text('Publish this listing first so the tracked link works'),
        findsOneWidget,
      );
      expect(find.text('Copy link'), findsNothing);
      expect(find.text('Copy text'), findsNothing);
      await tester.scrollUntilVisible(
        find.text('Available from'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Not specified'));
      await tester.pumpAndSettle();
      expect(find.text('Available from'), findsOneWidget);

      // Select Available from date via picker and allow clearing it.
      await tester.tap(find.text('Not specified'));
      await tester.pumpAndSettle();
      expect(find.byType(DatePickerDialog), findsOneWidget);
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Clear date'), findsOneWidget);

      // Invalid numeric input or areaSqft < 100 shows inline errors without hitting API.
      await tester.scrollUntilVisible(
        find.widgetWithText(TextField, 'Asking price (SGD)'),
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(
        find.widgetWithText(TextField, 'Asking price (SGD)'),
      );
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Asking price (SGD)'),
        'S\$ 7,200',
      );
      await tester.scrollUntilVisible(
        find.widgetWithText(TextField, 'Sqft'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.enterText(find.widgetWithText(TextField, 'Sqft'), '80');
      await tester.scrollUntilVisible(
        find.text('Publish listing'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Publish listing'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Publish listing'));
      await tester.pumpAndSettle();
      expect(find.text('Minimum 100 sqft'), findsOneWidget);
      expect(api.savedListingPayloads, isEmpty);

      // Fix Sqft with comma formatting and publish.
      await tester.scrollUntilVisible(
        find.widgetWithText(TextField, 'Sqft'),
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.enterText(find.widgetWithText(TextField, 'Sqft'), '1,250');
      await tester.scrollUntilVisible(
        find.text('Publish listing'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Publish listing'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Publish listing'));
      await tester.pumpAndSettle();
      expect(api.savedListingPayloads.length, 1);
      expect(api.savedListingPayloads.first['askingPrice'], 7200);
      expect(api.savedListingPayloads.first['areaSqft'], 1250);
      expect(api.savedListingPayloads.first['availableFrom'], isNotNull);
      expect(api.savedListingPayloads.first['published'], isTrue);

      // Once published, Copy link and Copy text are enabled.
      await tester.scrollUntilVisible(
        find.text('Copy text'),
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Copy text'));
      await tester.pumpAndSettle();
      expect(find.text('Copy link'), findsOneWidget);
      expect(find.text('Copy text'), findsOneWidget);

      // Editing a field and tapping Copy text warns about unsaved edits.
      await tester.scrollUntilVisible(
        find.widgetWithText(TextField, 'Asking price (SGD)'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(
        find.widgetWithText(TextField, 'Asking price (SGD)'),
      );
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Asking price (SGD)'),
        '7500',
      );
      await tester.scrollUntilVisible(
        find.text('Copy text'),
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Copy text'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Copy text'));
      await tester.pumpAndSettle();
      expect(find.text('Unsaved listing changes'), findsOneWidget);
      expect(find.text('Save & copy'), findsOneWidget);
    },
  );

  testWidgets(
    'MarketingPhotosScreen shows clean credit labels and filtered Save all retry',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;

      // Unlimited plan never prints 999/999 AI left (PRO).
      final unlimitedApi = _FakeMarketingApi(
        stagingUsage: const StagingUsage(
          used: 0,
          limit: 999,
          remaining: 999,
          plan: 'PRO',
          unlimited: true,
        ),
        initial: const [
          MarketingAsset(
            id: 'a-liv',
            propertyId: 'prop-1',
            roomLabel: 'Living room',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 0,
            createdAt: '2026-12-02T00:00:00Z',
            url: 'mem://liv',
          ),
          MarketingAsset(
            id: 'a-bed1',
            propertyId: 'prop-1',
            roomLabel: 'Bedroom',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 1,
            createdAt: '2026-12-02T00:01:00Z',
            url: 'mem://bed1',
          ),
          MarketingAsset(
            id: 'a-bed2',
            propertyId: 'prop-1',
            roomLabel: 'Bedroom',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 2,
            createdAt: '2026-12-02T00:02:00Z',
            url: 'mem://bed2',
          ),
        ],
      );

      final savedIds = <String>[];
      var failSecondSave = true;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: unlimitedApi,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (url) async {
              if (url == 'mem://bed2' && failSecondSave) {
                failSecondSave = false;
                throw const ApiFailure('Network glitch', 500);
              }
              return bytes;
            },
            photoSaver: (b, {required name}) async {
              savedIds.add(name);
            },
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();

      expect(find.textContaining('Unlimited staging'), findsOneWidget);
      expect(find.textContaining('999/999'), findsNothing);
      expect(find.text('Stage photos'), findsOneWidget);

      // Filter to Bedroom (2 photos) -> Save all operates on visible only and retries only skipped failure.
      await tester.ensureVisible(find.widgetWithText(ChoiceChip, 'Bedroom'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ChoiceChip, 'Bedroom'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save all'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Save 2 photos'));
      await tester.pumpAndSettle();

      expect(savedIds.length, 1);
      expect(find.textContaining('Saved 1 of 2 photos'), findsOneWidget);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(savedIds.length, 2);
      expect(find.text('Saved 2 photos'), findsOneWidget);
    },
  );

  testWidgets(
    'MarketingPhotosScreen partial upload isolates per-file errors and offers Retry',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;

      final partialApi = _FakeMarketingApi(failUploadSeqs: {1});
      final picker3 = _FakePicker([
        for (var i = 0; i < 3; i++)
          XFile.fromData(bytes, name: 'p_$i.jpg', mimeType: 'image/jpeg'),
      ]);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: partialApi,
            picker: picker3,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();
      await tester.tap(find.text('Add photos'));
      await tester.pumpAndSettle();
      expect(
        find.text('1 photo failed to upload and will not be staged.'),
        findsOneWidget,
      );
      expect(find.text('Retry'), findsOneWidget);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(
        find.text('1 photo failed to upload and will not be staged.'),
        findsNothing,
      );
    },
  );

  testWidgets(
    'MarketingPhotosScreen multi-photo upload passes initialDetections for photos 2..N',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;

      final multiApi = _FakeMarketingApi(
        uploadDetections: const {
          0: RoomDetection(
            label: 'Living room',
            suggestedLabel: 'Living room',
            confidence: 'high',
            alternatives: ['Living room', 'Dining room'],
          ),
          1: RoomDetection(
            label: 'Room',
            suggestedLabel: 'Study',
            confidence: 'low',
            alternatives: ['Study', 'Balcony', 'Utility'],
          ),
        },
      );
      final picker2 = _FakePicker([
        for (var i = 0; i < 2; i++)
          XFile.fromData(bytes, name: 'm_$i.jpg', mimeType: 'image/jpeg'),
      ]);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: multiApi,
            picker: picker2,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();
      await tester.tap(find.text('Add photos'));
      await tester.pumpAndSettle();
      expect(find.text('Batch virtual staging'), findsOneWidget);
      await tester.tap(find.byTooltip('Cancel'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Original').first);
      await tester.pumpAndSettle();
      expect(find.byType(PhotoStudioEditorScreen), findsOneWidget);
      await tester.tap(find.byTooltip('Next shot'));
      await tester.pumpAndSettle();
      expect(find.text('Confirm room:'), findsOneWidget);
      expect(find.text('Study'), findsOneWidget);
      expect(find.text('Balcony'), findsOneWidget);
    },
  );

  testWidgets('BrandingDrawer displays helper note under Agency name', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: BrandingDrawer(api: _FakeMarketingApi(agencyBranding: null)),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(
      find.text('Required to save branding and photo watermarks.'),
      findsOneWidget,
    );
  });

  testWidgets(
    'Darkroom handles orphan variants, inline Edit branding, HD badge, and trial exhausted Upgrade CTA',
    (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;

      const orphan = MarketingAsset(
        id: 'orphan-stg',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        qualityTier: 'STUDIO_HD',
        sourceAssetId: 'deleted-orig',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orphan',
      );
      final orphanApi = _FakeMarketingApi(
        initial: const [orphan],
        agencyBranding: null,
        stagingUsage: const StagingUsage(
          used: 1,
          limit: 1,
          remaining: 0,
          plan: 'FREE',
          isTrial: true,
        ),
      );
      final orphanWorkspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: orphanApi.stagingUsage,
        assets: const [orphan],
        branding: null,
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: orphanWorkspace,
            groups: buildStudioPhotoGroups(orphanWorkspace.assets),
            initialIndex: 0,
            api: orphanApi,
            billing: _FakeStoreBilling(),
            imageFor: (_) => MemoryImage(bytes),
            bytesFor: (_) async => bytes,
            onWorkspaceChanged: () => orphanApi.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Split'), findsNothing);
      expect(find.text('HD'), findsOneWidget);

      // Delete orphan uses "Delete marketing photo?" instead of "Delete this version?".
      await tester.tap(find.text('Delete'));
      await tester.pumpAndSettle();
      expect(find.text('Delete marketing photo?'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();

      // Export when branding is empty shows inline "Edit branding" link.
      await tester.tap(find.text('Export'));
      await tester.pumpAndSettle();
      expect(find.text('Edit branding'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();

      // Stage room when trial exhausted disables Standard & HD (2K) and shows Upgrade to Pro CTA.
      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();
      expect(find.text('Needs 2 credits'), findsOneWidget);
      expect(find.text('Not enough credits'), findsOneWidget);
      await tester.ensureVisible(find.text('Upgrade to Pro'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Upgrade to Pro'));
      await tester.pumpAndSettle();
      expect(find.byType(BillingScreen), findsOneWidget);
    },
  );

  testWidgets(
    'Darkroom shows inline room switch error, tailored style CTAs, Retry SnackBar, and 403 workspace sync',
    (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;

      const orig = MarketingAsset(
        id: 'orig-403',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig',
      );
      final syncApi = _FakeMarketingApi(
        initial: const [orig],
        stagingUsage: const StagingUsage(
          used: 1,
          limit: 1,
          remaining: 0,
          plan: 'FREE',
          isTrial: true,
        ),
        roomDetectionResult: const RoomDetection(
          label: 'Bedroom',
          suggestedLabel: 'Bedroom',
          confidence: 'high',
          alternatives: ['Bedroom', 'Living room'],
          mismatch: true,
          currentLabel: 'Living room',
        ),
        renameError: const ApiFailure('Could not rename room right now', 500),
        stageError: const ApiFailure('Temporary staging failure', 500),
      );
      final staleWorkspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: const StagingUsage(
          used: 0,
          limit: 1,
          remaining: 1,
          plan: 'FREE',
          isTrial: true,
        ),
        assets: const [orig],
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: staleWorkspace,
            groups: buildStudioPhotoGroups(staleWorkspace.assets),
            initialIndex: 0,
            api: syncApi,
            imageFor: (_) => MemoryImage(bytes),
            bytesFor: (_) async => bytes,
            onWorkspaceChanged: () => syncApi.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();

      // Switch failure renders inline inside drawer.
      await tester.ensureVisible(find.text('Switch to Bedroom'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Switch to Bedroom'));
      await tester.pumpAndSettle();
      expect(find.text('Could not rename room right now'), findsOneWidget);

      // Tailored submit CTAs for Declutter only and Blue sky & twilight.
      await tester.ensureVisible(find.text('Declutter only'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Declutter only'));
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(FilledButton, 'Declutter room (1 credit)'),
        findsOneWidget,
      );
      await tester.ensureVisible(find.text('Blue sky & twilight'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Blue sky & twilight'));
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(FilledButton, 'Apply sky & twilight (1 credit)'),
        findsOneWidget,
      );

      // Staging error 500 shows Retry on SnackBar; Retry then hits 403 and syncs workspace.
      syncApi.stageError = const ApiFailure('Temporary staging failure', 500);
      await tester.tap(
        find.widgetWithText(FilledButton, 'Apply sky & twilight (1 credit)'),
      );
      await tester.pumpAndSettle();
      expect(find.text('Temporary staging failure'), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);

      syncApi.stageError = const ApiFailure('Limit reached', 403);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(syncApi.marketingAssetsCalls, 1);
      expect(find.text('0 left'), findsOneWidget);
    },
  );

  testWidgets(
    'Darkroom InteractiveViewer enables pan when zoomed and resets zoom when switching shots',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      const shot1 = MarketingAsset(
        id: 'zoom-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://z1',
      );
      const shot2 = MarketingAsset(
        id: 'zoom-2',
        propertyId: 'prop-1',
        roomLabel: 'Bedroom',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 1,
        createdAt: '2026-12-02T00:01:00Z',
        url: 'mem://z2',
      );
      final api = _FakeMarketingApi(initial: const [shot1, shot2]);
      final ws = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: api.stagingUsage,
        assets: const [shot1, shot2],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: ws,
            groups: buildStudioPhotoGroups(ws.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(bytes),
            bytesFor: (_) async => bytes,
            onWorkspaceChanged: () => api.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      var viewer = tester.widget<InteractiveViewer>(
        find.byType(InteractiveViewer),
      );
      expect(viewer.panEnabled, isFalse);
      final controller = viewer.transformationController!;

      // Zoom in -> panEnabled flips true.
      controller.value = Matrix4.diagonal3Values(2.0, 2.0, 1.0);
      await tester.pump();
      viewer = tester.widget<InteractiveViewer>(find.byType(InteractiveViewer));
      expect(viewer.panEnabled, isTrue);

      // Switching via Next shot resets zoom back to identity and panEnabled to false.
      await tester.tap(find.byTooltip('Next shot'));
      await tester.pumpAndSettle();
      viewer = tester.widget<InteractiveViewer>(find.byType(InteractiveViewer));
      expect(controller.value, Matrix4.identity());
      expect(viewer.panEnabled, isFalse);
    },
  );

  testWidgets(
    'Batch staging drawer shows credit shortfall diff and 1-tap cap button',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeMarketingApi(
        stagingUsage: const StagingUsage(
          used: 58,
          limit: 60,
          remaining: 2,
          plan: 'PRO',
        ),
        initial: [
          for (var i = 1; i <= 4; i++)
            MarketingAsset(
              id: 'a-$i',
              propertyId: 'prop-1',
              roomLabel: 'Room $i',
              variant: 'ORIGINAL',
              mimeType: 'image/jpeg',
              sortOrder: i - 1,
              createdAt: '2026-12-05T00:0$i:00Z',
              url: 'mem://a$i',
            ),
        ],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();

      await tester.tap(find.text('Stage photos'));
      await tester.pumpAndSettle();
      expect(find.text('Batch virtual staging'), findsOneWidget);
      await tester.ensureVisible(
        find.text('Needs 4 credits and you have 2 left.'),
      );
      expect(find.text('Needs 4 credits and you have 2 left.'), findsOneWidget);
      await tester.ensureVisible(find.text('Stage first 2 photos instead'));
      await tester.tap(find.text('Stage first 2 photos instead'));
      await tester.pumpAndSettle();

      final ctaFinder = find.widgetWithText(
        FilledButton,
        'Stage 2 photos (2 credits)',
      );
      expect(ctaFinder, findsOneWidget);
      await tester.tap(ctaFinder);
      await tester.pumpAndSettle();

      expect(api.batchStageCalls.length, 1);
      final shortCall = api.batchStageCalls.single;
      expect(shortCall.$1, ['a-1', 'a-2']);
      expect(shortCall.$2, 'MODERN_CONDO');
      expect(shortCall.$3, 'STANDARD');
    },
  );

  testWidgets(
    'MarketingPhotosScreen shows background progress banner, polls transitions, and retries failed shots',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeMarketingApi(
        asyncBatchMode: true,
        stagingUsage: const StagingUsage(
          used: 3,
          limit: 60,
          remaining: 57,
          plan: 'PRO',
        ),
        initial: const [
          MarketingAsset(
            id: 'p-1',
            propertyId: 'prop-1',
            roomLabel: 'Living room',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 0,
            createdAt: '2026-12-05T00:00:00Z',
            url: 'mem://p1',
          ),
          MarketingAsset(
            id: 'stg-1',
            propertyId: 'prop-1',
            roomLabel: 'Living room',
            variant: 'STAGED',
            stagingStyle: 'MODERN_CONDO',
            sourceAssetId: 'p-1',
            mimeType: 'image/jpeg',
            sortOrder: 0,
            createdAt: '2026-12-05T00:00:10Z',
            url: 'mem://stg1',
          ),
          MarketingAsset(
            id: 'p-2',
            propertyId: 'prop-1',
            roomLabel: 'Bedroom',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 1,
            createdAt: '2026-12-05T00:01:00Z',
            url: 'mem://p2',
          ),
          MarketingAsset(
            id: 'p-3',
            propertyId: 'prop-1',
            roomLabel: 'Kitchen',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 2,
            createdAt: '2026-12-05T00:02:00Z',
            url: 'mem://p3',
          ),
        ],
        initialJobs: const [
          MarketingStagingJob(
            id: 'job-1',
            batchId: 'batch-live',
            sourceAssetId: 'p-1',
            style: 'MODERN_CONDO',
            qualityTier: 'STANDARD',
            creditsCost: 1,
            status: 'COMPLETED',
            resultAssetId: 'stg-1',
            createdAt: '2026-12-05T00:05:00Z',
            completedAt: '2026-12-05T00:05:10Z',
          ),
          MarketingStagingJob(
            id: 'job-2',
            batchId: 'batch-live',
            sourceAssetId: 'p-2',
            style: 'MODERN_CONDO',
            qualityTier: 'STANDARD',
            creditsCost: 1,
            status: 'PROCESSING',
            createdAt: '2026-12-05T00:05:01Z',
          ),
          MarketingStagingJob(
            id: 'job-3',
            batchId: 'batch-live',
            sourceAssetId: 'p-3',
            style: 'MODERN_CONDO',
            qualityTier: 'STANDARD',
            creditsCost: 1,
            status: 'QUEUED',
            createdAt: '2026-12-05T00:05:02Z',
          ),
        ],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));

      expect(find.text('Staging 2 of 3 photos'), findsOneWidget);
      expect(
        find.text(
          'Modern condo. Runs in the background. Safe to leave, we will notify you when done.',
        ),
        findsOneWidget,
      );
      expect(find.text('Staging...'), findsOneWidget);
      expect(find.text('Queued'), findsOneWidget);

      // Next poll cycle finishes p-2 and marks p-3 as failed (refunded).
      api.assets.add(
        const MarketingAsset(
          id: 'stg-2',
          propertyId: 'prop-1',
          roomLabel: 'Bedroom',
          variant: 'STAGED',
          stagingStyle: 'MODERN_CONDO',
          sourceAssetId: 'p-2',
          mimeType: 'image/jpeg',
          sortOrder: 1,
          createdAt: '2026-12-05T00:05:20Z',
          url: 'mem://stg2',
        ),
      );
      api.stagingJobs
        ..clear()
        ..addAll(const [
          MarketingStagingJob(
            id: 'job-1',
            batchId: 'batch-live',
            sourceAssetId: 'p-1',
            style: 'MODERN_CONDO',
            qualityTier: 'STANDARD',
            creditsCost: 1,
            status: 'COMPLETED',
            resultAssetId: 'stg-1',
            createdAt: '2026-12-05T00:05:00Z',
            completedAt: '2026-12-05T00:05:10Z',
          ),
          MarketingStagingJob(
            id: 'job-2',
            batchId: 'batch-live',
            sourceAssetId: 'p-2',
            style: 'MODERN_CONDO',
            qualityTier: 'STANDARD',
            creditsCost: 1,
            status: 'COMPLETED',
            resultAssetId: 'stg-2',
            createdAt: '2026-12-05T00:05:01Z',
            completedAt: '2026-12-05T00:05:20Z',
          ),
          MarketingStagingJob(
            id: 'job-3',
            batchId: 'batch-live',
            sourceAssetId: 'p-3',
            style: 'MODERN_CONDO',
            qualityTier: 'STANDARD',
            creditsCost: 1,
            status: 'FAILED',
            errorMessage: 'Window check failed. Credit refunded.',
            createdAt: '2026-12-05T00:05:02Z',
            completedAt: '2026-12-05T00:05:25Z',
          ),
        ]);

      await tester.pump(const Duration(seconds: 3));
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));

      expect(
        find.text('2 of 3 staged, 1 skipped (credits refunded)'),
        findsOneWidget,
      );
      expect(find.text('Review & export (2)'), findsOneWidget);
      expect(find.text('Skipped'), findsOneWidget);
      expect(find.text('Retry 1'), findsOneWidget);

      await tester.tap(find.text('Retry 1'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));

      expect(api.batchStageCalls.length, 1);
      final retryCall = api.batchStageCalls.single;
      expect(retryCall.$1, ['p-3']);
      expect(retryCall.$2, 'MODERN_CONDO');
      expect(retryCall.$3, 'STANDARD');

      // Dispose cleanly so the active polling timer is cancelled before teardown.
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'PhotoStudioEditorScreen runs single staging in background without blocking navigation',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      const shot1 = MarketingAsset(
        id: 's-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-05T00:00:00Z',
        url: 'mem://s1',
      );
      const shot2 = MarketingAsset(
        id: 's-2',
        propertyId: 'prop-1',
        roomLabel: 'Bedroom',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 1,
        createdAt: '2026-12-05T00:01:00Z',
        url: 'mem://s2',
      );
      final api = _FakeMarketingApi(
        asyncBatchMode: true,
        initial: const [shot1, shot2],
        stagingUsage: const StagingUsage(
          used: 0,
          limit: 60,
          remaining: 60,
          plan: 'PRO',
        ),
      );
      final ws = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: api.stagingUsage,
        assets: const [shot1, shot2],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: ws,
            groups: buildStudioPhotoGroups(ws.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(bytes),
            bytesFor: (_) async => bytes,
            onWorkspaceChanged: () => api.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Stage room (1 credit)'),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 250));

      expect(api.batchStageCalls.length, 1);
      final singleCall = api.batchStageCalls.single;
      expect(singleCall.$1, ['s-1']);
      expect(singleCall.$2, 'MODERN_CONDO');
      expect(singleCall.$3, 'STANDARD');
      expect(
        find.text('Staging in Modern condo, safe to swipe or leave'),
        findsOneWidget,
      );

      // User can advance to the next room immediately while shot 1 stages.
      await tester.tap(find.byTooltip('Next shot'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 250));
      expect(find.text('Bedroom'), findsWidgets);

      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'notificationScreen opens marketing photos tab when ?tab=photos is present',
    (tester) async {
      final api = _FakeMarketingApi();
      final photosTab = await notificationScreen(
        '/properties/prop-1/marketing?tab=photos',
        api,
      );
      final defaultTab = await notificationScreen(
        '/properties/prop-1/marketing',
        api,
      );

      expect(photosTab, isA<MarketingPhotosScreen>());
      expect((photosTab as MarketingPhotosScreen).initialTab, 0);
      expect(defaultTab, isA<MarketingPhotosScreen>());
      expect((defaultTab as MarketingPhotosScreen).initialTab, 1);
    },
  );

  testWidgets(
    'Drop & Go arms auto-start while uploads finish and submits mixed-style items',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final completers = List.generate(2, (_) => Completer<void>());
      final api = _FakeMarketingApi(
        asyncBatchMode: true,
        stagingUsage: const StagingUsage(
          used: 0,
          limit: 60,
          remaining: 60,
          plan: 'PRO',
        ),
        onUploadRequest: (idx) => completers[idx].future,
        uploadDetections: const {
          0: RoomDetection(
            label: 'Living room',
            suggestedLabel: 'Living room',
            confidence: 'high',
            alternatives: ['Living room'],
          ),
          1: RoomDetection(
            label: 'Balcony',
            suggestedLabel: 'Balcony',
            confidence: 'high',
            alternatives: ['Balcony'],
          ),
        },
      );
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'living.jpg', mimeType: 'image/jpeg'),
        XFile.fromData(bytes, name: 'balcony.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            picker: picker,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      await tester.tap(find.text('Add photos'));
      await tester.pumpAndSettle();
      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);

      final armButton = find.widgetWithText(
        FilledButton,
        'Upload & stage 2 photos',
      );
      expect(armButton, findsOneWidget);
      await tester.tap(armButton);
      await tester.pump();
      expect(find.textContaining('Starting automatically'), findsOneWidget);

      completers[0].complete();
      completers[1].complete();
      await tester.pumpAndSettle();

      expect(api.batchStageItemCalls.length, 1);
      final items = api.batchStageItemCalls.single.$1;
      expect(items.map((i) => (i.assetId, i.style)).toList(), [
        ('up-0', 'MODERN_CONDO'),
        ('up-1', 'DAY_TO_DUSK'),
      ]);
      expect(find.byType(BatchStagingComposerScreen), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'BatchStagingComposerScreen applies smart defaults, supports 1-tap override, and handles shortfall',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeMarketingApi(
        stagingUsage: const StagingUsage(
          used: 58,
          limit: 60,
          remaining: 2,
          plan: 'PRO',
        ),
        initial: const [
          MarketingAsset(
            id: 'r-1',
            propertyId: 'prop-1',
            roomLabel: 'Living room',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 0,
            createdAt: '2026-12-05T00:00:00Z',
            url: 'mem://r1',
          ),
          MarketingAsset(
            id: 'r-2',
            propertyId: 'prop-1',
            roomLabel: 'Balcony',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 1,
            createdAt: '2026-12-05T00:01:00Z',
            url: 'mem://r2',
          ),
          MarketingAsset(
            id: 'r-3',
            propertyId: 'prop-1',
            roomLabel: 'Bathroom',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 2,
            createdAt: '2026-12-05T00:02:00Z',
            url: 'mem://r3',
          ),
        ],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      await tester.tap(find.text('Stage photos'));
      await tester.pumpAndSettle();

      expect(find.text('2 photos, 2 credits, 1 skipped'), findsOneWidget);
      final composerBathroom = find.descendant(
        of: find.byType(BatchStagingComposerScreen),
        matching: find.text('Bathroom'),
      );
      await tester.ensureVisible(composerBathroom);
      await tester.pumpAndSettle();
      expect(find.text('Blue sky'), findsWidgets);
      expect(find.text('Best unstaged'), findsOneWidget);

      // Override skipped Bathroom photo -> triggers 3-credit shortfall against 2 left.
      await tester.tap(composerBathroom);
      await tester.pumpAndSettle();
      final drawerMin = find.descendant(
        of: find.byType(KiviloDrawer),
        matching: find.text(marketingStagingStyleLabel('MINIMALIST')),
      );
      await tester.ensureVisible(drawerMin);
      await tester.tap(drawerMin);
      await tester.pumpAndSettle();

      expect(find.text('Needs 3 credits and you have 2 left.'), findsOneWidget);
      await tester.tap(find.text('Stage first 2 photos instead'));
      await tester.pumpAndSettle();

      await tester.tap(
        find.widgetWithText(FilledButton, 'Stage 2 photos (2 credits)'),
      );
      await tester.pumpAndSettle();
      expect(api.batchStageItemCalls.length, 1);
      expect(
        api.batchStageItemCalls.single.$1
            .map((i) => (i.assetId, i.style))
            .toList(),
        [('r-1', 'MODERN_CONDO'), ('r-2', 'DAY_TO_DUSK')],
      );
    },
  );

  testWidgets(
    'BatchStagingReviewScreen toggles exclude, regenerates shot, and saves included photos',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeMarketingApi(
        stagingUsage: const StagingUsage(
          used: 2,
          limit: 60,
          remaining: 58,
          plan: 'PRO',
        ),
        initial: const [
          MarketingAsset(
            id: 'orig-1',
            propertyId: 'prop-1',
            roomLabel: 'Living room',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 0,
            createdAt: '2026-12-05T00:00:00Z',
            url: 'mem://o1',
          ),
          MarketingAsset(
            id: 'stg-1',
            propertyId: 'prop-1',
            roomLabel: 'Living room',
            variant: 'STAGED',
            stagingStyle: 'MODERN_CONDO',
            sourceAssetId: 'orig-1',
            mimeType: 'image/jpeg',
            sortOrder: 0,
            createdAt: '2026-12-05T00:01:00Z',
            url: 'mem://s1',
          ),
          MarketingAsset(
            id: 'orig-2',
            propertyId: 'prop-1',
            roomLabel: 'Balcony',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 1,
            createdAt: '2026-12-05T00:02:00Z',
            url: 'mem://o2',
          ),
          MarketingAsset(
            id: 'stg-2',
            propertyId: 'prop-1',
            roomLabel: 'Balcony',
            variant: 'STAGED',
            stagingStyle: 'DAY_TO_DUSK',
            sourceAssetId: 'orig-2',
            mimeType: 'image/jpeg',
            sortOrder: 1,
            createdAt: '2026-12-05T00:03:00Z',
            url: 'mem://s2',
          ),
        ],
        initialJobs: const [
          MarketingStagingJob(
            id: 'j-1',
            batchId: 'b-done',
            sourceAssetId: 'orig-1',
            style: 'MODERN_CONDO',
            qualityTier: 'STANDARD',
            creditsCost: 1,
            status: 'COMPLETED',
            resultAssetId: 'stg-1',
            createdAt: '2026-12-05T00:00:10Z',
            completedAt: '2026-12-05T00:01:00Z',
          ),
          MarketingStagingJob(
            id: 'j-2',
            batchId: 'b-done',
            sourceAssetId: 'orig-2',
            style: 'DAY_TO_DUSK',
            qualityTier: 'STANDARD',
            creditsCost: 1,
            status: 'COMPLETED',
            resultAssetId: 'stg-2',
            createdAt: '2026-12-05T00:00:11Z',
            completedAt: '2026-12-05T00:03:00Z',
          ),
        ],
      );
      final savedUrls = <String>[];

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (url) async {
              savedUrls.add(url);
              return bytes;
            },
            photoSaver: (_, {required name}) async {},
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      await tester.tap(find.text('Review & export (2)'));
      await tester.pumpAndSettle();
      expect(find.byType(BatchStagingReviewScreen), findsOneWidget);
      expect(find.text('1 of 2, Living room'), findsOneWidget);

      // Regenerate Living room in Japandi.
      await tester.tap(find.text('Regenerate'));
      await tester.pumpAndSettle();
      final japandiLabel = marketingStagingStyleLabel('JAPANDI');
      await tester.ensureVisible(find.text(japandiLabel));
      await tester.tap(find.text(japandiLabel));
      await tester.pumpAndSettle();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Regenerate (1 credit)'),
      );
      await tester.pumpAndSettle();
      expect(api.batchStageItemCalls.length, 1);
      expect(
        api.batchStageItemCalls.single.$1
            .map((i) => (i.assetId, i.style))
            .toList(),
        [('orig-1', 'JAPANDI')],
      );

      // Advance to Balcony and exclude it.
      await tester.tap(find.byTooltip('Next staged'));
      await tester.pumpAndSettle();
      expect(find.text('2 of 2, Balcony'), findsOneWidget);
      await tester.tap(find.text('Included'));
      await tester.pumpAndSettle();
      expect(find.text('Excluded'), findsOneWidget);
      expect(find.text('Save 1 staged photo'), findsOneWidget);

      await tester.tap(find.text('Save 1 staged photo'));
      await tester.pumpAndSettle();
      // Confirm save drawer.
      await tester.tap(find.widgetWithText(FilledButton, 'Save 1 photo'));
      await tester.pumpAndSettle();
      expect(savedUrls, ['mem://staged']);
    },
  );

  testWidgets(
    'MarketingPhotosScreen opens kickoff drawer on explicit tap, saves draft, and hydrates Listing & blast',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _FakeMarketingApi();

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            promptListingCopy: true,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      // Does not auto-pop on cold open; opens when the agent explicitly taps the inline CTA.
      expect(find.byType(CampaignCopyKickoffSheet), findsNothing);
      await tester.tap(find.text('Draft listing copy & nearby MRT (free)'));
      await tester.pumpAndSettle();

      expect(find.byType(CampaignCopyKickoffSheet), findsOneWidget);
      expect(find.text('Draft your listing description?'), findsOneWidget);
      expect(find.text('Generate listing copy'), findsOneWidget);

      await tester.tap(find.text('Generate listing copy'));
      await tester.pumpAndSettle();

      expect(api.generatedCopyPayloads.length, 1);
      expect(api.generatedCopyPayloads.single['saveDraft'], true);
      expect(find.text('Verified with OneMap & MOE data'), findsOneWidget);
      expect(
        find.text('2BR Condominium at Marina One (For Rent)'),
        findsOneWidget,
      );

      await tester.tap(find.text('Edit listing & publish'));
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();

      expect(find.text('Draft your listing description?'), findsNothing);
      expect(find.byType(ListingBlastSection), findsOneWidget);
      expect(
        find.text('2BR Condominium at Marina One (For Rent)'),
        findsWidgets,
      );
    },
  );

  testWidgets(
    'MarketingPhotosScreen with promptListingCopy does not pop drawer when listing description already exists, and Skip reveals inline button',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final apiWithDesc = _FakeMarketingApi(
        listingWorkspace: const PropertyListingWorkspace(
          propertyId: 'prop-1',
          propertyAddress: '12 Marina Way #18-04',
          country: 'SG',
          currency: 'SGD',
          listing: PropertyListingInfo(
            published: false,
            listingType: 'RENT',
            title: 'Existing headline',
            description: 'Existing verified description',
          ),
          channels: [],
          analytics: ListingAnalytics(),
          enquiries: [],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            key: const ValueKey('with-desc'),
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: apiWithDesc,
            promptListingCopy: true,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();
      expect(find.text('Draft your listing description?'), findsNothing);

      // Fresh campaign skipped shows inline button on empty Photos card.
      final apiEmpty = _FakeMarketingApi();
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            key: const ValueKey('without-desc'),
            propertyId: 'prop-2',
            propertyAddress: '8 Scotts Road #10-01',
            api: apiEmpty,
            promptListingCopy: true,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      expect(find.text('Draft your listing description?'), findsNothing);
      expect(
        find.text('Draft listing copy & nearby MRT (free)'),
        findsOneWidget,
      );
      await tester.tap(find.text('Draft listing copy & nearby MRT (free)'));
      await tester.pumpAndSettle();
      expect(find.text('Draft your listing description?'), findsOneWidget);
      await tester.tap(find.text('Skip for now'));
      await tester.pumpAndSettle();
      expect(find.text('Draft your listing description?'), findsNothing);
      expect(
        find.text('Draft listing copy & nearby MRT (free)'),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'MarketingPhotosScreen barrier dismiss of Stage 2 kickoff drawer refreshes Listing & blast, and StudioScreen shows needsMoreSeats copy',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _FakeMarketingApi();
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            promptListingCopy: true,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      expect(find.text('Draft your listing description?'), findsNothing);
      await tester.tap(find.text('Draft listing copy & nearby MRT (free)'));
      await tester.pumpAndSettle();
      expect(find.text('Draft your listing description?'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'Asking price (S\$, optional)'),
        '6500',
      );
      await tester.tap(find.text('Generate listing copy'));
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();
      expect(find.text('Verified with OneMap & MOE data'), findsOneWidget);

      // Dismiss bottom sheet by tapping modal barrier/scrim outside sheet.
      await tester.tapAt(const Offset(10, 40));
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      // Switching to Listing shows the drafted listing immediately.
      await tester.tap(find.text('Listing'));
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(
          TextField,
          '2BR Condominium at Marina One (For Rent)',
        ),
        findsOneWidget,
      );

      // StudioScreen renders seat guidance when needsMoreSeats is true.
      final seatsApi = _FakeMarketingApi(
        overview: const StudioOverview(
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 0,
            limit: 0,
            remaining: 0,
            plan: 'PRO',
            needsMoreSeats: true,
          ),
          origin: 'https://my.kivilo.app',
          properties: [],
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(api: seatsApi),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Add Pro seats for active team members to unlock staging, HDR free',
        ),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'BatchStagingReviewScreen keeps in-flight restage tracking across overlapping polls and ignores older failures',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      const usage = StagingUsage(
        used: 1,
        limit: 60,
        remaining: 59,
        plan: 'PRO',
      );
      const orig1 = MarketingAsset(
        id: 'orig-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-05T00:00:00Z',
        url: 'mem://o1',
      );
      const stg1 = MarketingAsset(
        id: 'stg-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        sourceAssetId: 'orig-1',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-05T00:01:00Z',
        url: 'mem://s1',
      );
      const orig2 = MarketingAsset(
        id: 'orig-2',
        propertyId: 'prop-1',
        roomLabel: 'Balcony',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 1,
        createdAt: '2026-12-05T00:02:00Z',
        url: 'mem://o2',
      );
      const stg2 = MarketingAsset(
        id: 'stg-2',
        propertyId: 'prop-1',
        roomLabel: 'Balcony',
        variant: 'STAGED',
        stagingStyle: 'DAY_TO_DUSK',
        sourceAssetId: 'orig-2',
        mimeType: 'image/jpeg',
        sortOrder: 1,
        createdAt: '2026-12-05T00:03:00Z',
        url: 'mem://s2',
      );
      const oldFailOrig1 = MarketingStagingJob(
        id: 'j-old-fail',
        batchId: 'b-old',
        sourceAssetId: 'orig-1',
        style: 'MINIMALIST',
        qualityTier: 'STANDARD',
        creditsCost: 1,
        status: 'FAILED',
        errorMessage: 'Old failure',
        createdAt: '2026-12-05T00:00:30Z',
      );
      const queuedBalcony = MarketingStagingJob(
        id: 'j-b2',
        batchId: 'b-2',
        sourceAssetId: 'orig-2',
        style: 'DAY_TO_DUSK',
        qualityTier: 'STANDARD',
        creditsCost: 1,
        status: 'QUEUED',
        createdAt: '2026-12-05T00:05:00Z',
      );
      const queuedLiving = MarketingStagingJob(
        id: 'j-l1-new',
        batchId: 'b-3',
        sourceAssetId: 'orig-1',
        style: 'JAPANDI',
        qualityTier: 'STANDARD',
        creditsCost: 1,
        status: 'QUEUED',
        createdAt: '2026-12-05T00:06:00Z',
      );

      final api = _FakeMarketingApi(
        stagingUsage: usage,
        initial: const [orig1, stg1, orig2, stg2],
        initialJobs: const [oldFailOrig1],
      );
      final initialWorkspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: usage,
        assets: const [orig1, stg1, orig2, stg2],
        stagingJobs: const [oldFailOrig1],
      );

      var pollReturnsCompleted = false;
      var pollCalls = 0;
      final livingCompleter = Completer<MarketingStagingBatchResult>();
      api.onStageBatch = (items, quality) async {
        final item = items.single;
        if (item.assetId == 'orig-2') {
          return const MarketingStagingBatchResult(
            batchId: 'b-2',
            jobs: [queuedBalcony],
            stagingUsage: usage,
          );
        }
        return livingCompleter.future;
      };

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BatchStagingReviewScreen(
            propertyId: 'prop-1',
            workspace: initialWorkspace,
            stagedGroups: buildStudioPhotoGroups(initialWorkspace.assets),
            api: api,
            imageFor: (_) => MemoryImage(bytes),
            onRefreshWorkspace: () async {
              pollCalls++;
              if (!pollReturnsCompleted) {
                return const MarketingWorkspace(
                  propertyId: 'prop-1',
                  propertyAddress: '12 Marina Way #18-04',
                  country: 'SG',
                  stagingEnabled: true,
                  stagingUsage: usage,
                  assets: [orig1, stg1, orig2, stg2],
                  stagingJobs: [queuedBalcony, oldFailOrig1],
                );
              }
              return const MarketingWorkspace(
                propertyId: 'prop-1',
                propertyAddress: '12 Marina Way #18-04',
                country: 'SG',
                stagingEnabled: true,
                stagingUsage: usage,
                assets: [
                  orig1,
                  stg1,
                  MarketingAsset(
                    id: 'stg-1-japandi',
                    propertyId: 'prop-1',
                    roomLabel: 'Living room',
                    variant: 'STAGED',
                    stagingStyle: 'JAPANDI',
                    sourceAssetId: 'orig-1',
                    mimeType: 'image/jpeg',
                    sortOrder: 0,
                    createdAt: '2026-12-05T00:07:00Z',
                    url: 'mem://s1-j',
                  ),
                  orig2,
                  stg2,
                ],
                stagingJobs: [
                  MarketingStagingJob(
                    id: 'j-l1-new',
                    batchId: 'b-3',
                    sourceAssetId: 'orig-1',
                    style: 'JAPANDI',
                    qualityTier: 'STANDARD',
                    creditsCost: 1,
                    status: 'COMPLETED',
                    resultAssetId: 'stg-1-japandi',
                    createdAt: '2026-12-05T00:06:00Z',
                    completedAt: '2026-12-05T00:07:00Z',
                  ),
                  MarketingStagingJob(
                    id: 'j-b2',
                    batchId: 'b-2',
                    sourceAssetId: 'orig-2',
                    style: 'DAY_TO_DUSK',
                    qualityTier: 'STANDARD',
                    creditsCost: 1,
                    status: 'COMPLETED',
                    resultAssetId: 'stg-2',
                    createdAt: '2026-12-05T00:05:00Z',
                    completedAt: '2026-12-05T00:06:00Z',
                  ),
                  oldFailOrig1,
                ],
              );
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Start an active poll timer via orig-2 first so ticks run while orig-1 submits.
      await tester.tap(find.byTooltip('Next staged'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Regenerate'));
      await tester.pumpAndSettle();
      final duskLabel = marketingStagingStyleLabel('DAY_TO_DUSK');
      await tester.ensureVisible(find.text(duskLabel).last);
      await tester.tap(find.text(duskLabel).last);
      await tester.pumpAndSettle();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Regenerate (1 credit)').last,
      );
      await tester.pumpAndSettle();

      // Navigate back to orig-1 and start a second restage whose POST stays in flight.
      await tester.tap(find.byTooltip('Previous staged'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Regenerate'));
      await tester.pumpAndSettle();
      final japandiLabel = marketingStagingStyleLabel('JAPANDI');
      await tester.ensureVisible(find.text(japandiLabel).last);
      await tester.pumpAndSettle();
      await tester.tap(find.text(japandiLabel).last);
      await tester.pumpAndSettle();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Regenerate (1 credit)').last,
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));

      // Trigger poll tick while orig-1 POST is still in flight.
      await tester.pump(const Duration(seconds: 2));
      expect(pollCalls, greaterThanOrEqualTo(1));
      expect(find.text('Old failure'), findsNothing);

      // Complete orig-1 POST and verify follow-up poll tracks j-l1-new cleanly.
      pollReturnsCompleted = true;
      livingCompleter.complete(
        const MarketingStagingBatchResult(
          batchId: 'b-3',
          jobs: [queuedLiving],
          stagingUsage: usage,
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(seconds: 2));
      await tester.pumpAndSettle();

      expect(find.text('Old failure'), findsNothing);
      final callsBeforeIdle = pollCalls;
      await tester.pump(const Duration(seconds: 4));
      expect(pollCalls, callsBeforeIdle);
    },
  );

  testWidgets(
    'PhotoStudioEditorScreen shows Adjust this look on staged photos and submits adjustmentNote',
    (tester) async {
      final origPng = (await tester.runAsync(
        () => _solidPng(80, 60, const Color(0xFFD8D4CC)),
      ))!;
      final stagedPng = (await tester.runAsync(
        () => _solidPng(80, 60, const Color(0xFF9C8E7D)),
      ))!;
      final orig = const MarketingAsset(
        id: 'orig-adj-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        width: 800,
        height: 600,
        sortOrder: 0,
        createdAt: '2026-12-15T00:00:00Z',
        url: 'mem://orig',
        posterUrl: 'mem://orig',
      );
      final staged = const MarketingAsset(
        id: 'stg-adj-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        qualityTier: 'STANDARD',
        creditsCost: 1,
        sourceAssetId: 'orig-adj-1',
        mimeType: 'image/jpeg',
        width: 800,
        height: 600,
        sortOrder: 0,
        createdAt: '2026-12-15T00:01:00Z',
        url: 'mem://staged',
        posterUrl: 'mem://staged',
      );
      final api = _FakeMarketingApi(
        initial: [orig, staged],
        stagingUsage: const StagingUsage(
          used: 10,
          limit: 100,
          remaining: 90,
          plan: 'PRO',
        ),
      );
      final workspace = await api.marketingAssets('prop-1');

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: workspace,
            groups: buildStudioPhotoGroups(workspace.assets),
            initialIndex: 0,
            api: api,
            imageFor: (url) =>
                MemoryImage(url == 'mem://orig' ? origPng : stagedPng),
            bytesFor: (url) async => url == 'mem://orig' ? origPng : stagedPng,
            onWorkspaceChanged: () => api.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Staged view opens on the latest look (staged) and shows slim 2-up Adjust + Stage room row.
      expect(find.widgetWithText(FilledButton, 'Adjust'), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, 'Adjust'));
      await tester.pumpAndSettle();

      // Toggle Original reference preview and ensure tapping canvas flips back without mis-pinning.
      expect(
        find.byKey(const ValueKey('adjust-toggle-original')),
        findsOneWidget,
      );
      expect(find.text('Tap to pin spot'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('adjust-toggle-original')));
      await tester.pumpAndSettle();
      expect(find.text('Original reference'), findsOneWidget);
      expect(find.text('Staged'), findsOneWidget);
      expect(find.text('Spot pinned'), findsNothing);

      // Tapping the canvas while viewing Original returns cleanly to Staged without pinning.
      await tester.tap(find.byKey(const ValueKey('adjust-pin-canvas')));
      await tester.pumpAndSettle();
      expect(find.text('Original reference'), findsNothing);
      expect(find.text('Tap to pin spot'), findsOneWidget);
      expect(find.text('Spot pinned'), findsNothing);

      // Tap staged preview to pin a focus spot and verify toggling Original preserves the pin.
      await tester.tap(find.byKey(const ValueKey('adjust-pin-canvas')));
      await tester.pumpAndSettle();
      expect(find.text('Spot pinned'), findsOneWidget);
      expect(find.text('Clear'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('adjust-toggle-original')));
      await tester.pumpAndSettle();
      expect(find.text('Original reference'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('adjust-toggle-original')));
      await tester.pumpAndSettle();
      expect(find.text('Spot pinned'), findsOneWidget);

      await tester.tap(find.text('Match original fixtures'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Apply adjustment (1 credit)'),
      );
      await tester.pumpAndSettle();

      expect(api.stagedAdjustmentCalls, hasLength(1));
      final (
        calledAssetId,
        calledStyle,
        calledQuality,
        calledNote,
        calledFocusX,
        calledFocusY,
      ) = api.stagedAdjustmentCalls.single;
      expect(calledAssetId, 'stg-adj-1');
      expect(calledStyle, 'MODERN_CONDO');
      expect(calledQuality, 'STANDARD');
      expect(calledNote, contains('window grilles'));
      expect(calledFocusX, isNotNull);
      expect(calledFocusY, isNotNull);
      expect(find.text('Modern condo 2'), findsOneWidget);
      expect(
        find.text('Adjusted look saved alongside your previous version.'),
        findsOneWidget,
      );
    },
  );
}
