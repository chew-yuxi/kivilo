import 'dart:io';

import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';

import '../l10n/l10n.dart';
import 'api.dart';
import 'capture_backend.dart';
import 'capture_queue.dart';
import 'capture_store.dart';
import 'kivilo_auth.dart';
import 'uploader.dart';

/// The storage type of a photo from its first bytes, or null for anything storage will
/// not take. The file name cannot be trusted: Android's picker keeps a HEIC's name on
/// the JPEG it re-encodes it to.
Future<String?> photoMimeType(File file) async {
  final handle = await file.open();
  final List<int> head;
  try {
    head = await handle.read(12);
  } finally {
    await handle.close();
  }
  bool starts(List<int> bytes, [int offset = 0]) =>
      head.length >= offset + bytes.length &&
      Iterable<int>.generate(
        bytes.length,
      ).every((i) => head[offset + i] == bytes[i]);
  if (starts([0xFF, 0xD8, 0xFF])) return 'image/jpeg';
  if (starts([0x89, 0x50, 0x4E, 0x47])) return 'image/png';
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) {
    return 'image/webp';
  }
  return null;
}

/// Photos for one change on a draft update to a signed report. A photo goes through the
/// same durable queue as a room capture: copied into app storage before anything else,
/// then carried straight to storage on a signed URL and registered, and retried (here,
/// and whenever the app resumes) until the server confirms it. A capture is never lost.
class AddendumPhotos {
  AddendumPhotos({Api? api}) : _api = api ?? Api();

  final Api _api;
  final _picker = ImagePicker();

  static String queueOwner(String addendumId) =>
      '$addendumQueueOwnerPrefix$addendumId';

  /// Takes or picks one photo for [entryId]. Null if the person cancelled; true once it
  /// has reached the draft, false if it is saved on the phone and still to upload.
  Future<bool?> add({
    required String addendumId,
    required String entryId,
    required ImageSource source,
  }) async {
    final ownerId = KiviloAuth.instance.currentUser?.id;
    if (ownerId == null) {
      throw ApiFailure(t.accountChangedPage, 401);
    }
    final root = await getApplicationSupportDirectory();
    for (final blocker in [
      supportingDocumentPickerFilename,
      'capture-picker.json',
      'finding-picker.json',
    ]) {
      if (await File('${root.path}/$blocker').exists()) {
        throw const ApiFailure(
          'Finish or retry your previous photo selection before taking another.',
          null,
        );
      }
    }
    // A quality below 100 makes both platforms re-encode: iOS writes a HEIC out as JPEG
    // and Android decodes and compresses it to JPEG (or PNG, with transparency).
    final photo = await _picker.pickImage(
      source: source,
      maxWidth: evidencePhotoEdge,
      maxHeight: evidencePhotoEdge,
      imageQuality: evidencePhotoQuality,
      requestFullMetadata: false,
    );
    if (photo == null) return null;
    if (KiviloAuth.instance.currentUser?.id != ownerId) {
      throw ApiFailure(t.accountChangedPage, 401);
    }
    final file = File(photo.path);
    final mimeType = await photoMimeType(file);
    if (mimeType == null) {
      throw ApiFailure(
        t.photoFormatUnsupported,
        null,
      );
    }
    final clientId = newCaptureId();
    final queueOwnerId = queueOwner(addendumId);
    final queue = CaptureQueue();
    try {
      await CaptureStore(queue: queue, root: root).save(
        source: file,
        ownerId: ownerId,
        inspectionId: queueOwnerId,
        roomId: entryId,
        kind: 'PHOTO',
        extension: switch (mimeType) {
          'image/png' => 'png',
          'image/webp' => 'webp',
          _ => 'jpg',
        },
        mimeType: mimeType,
        clientId: clientId,
      );
      if (KiviloAuth.instance.currentUser?.id != ownerId) {
        throw ApiFailure(t.accountChangedPage, 401);
      }
      await Uploader(
        queue: queue,
        backend: RoutingEvidenceBackend(_api.dio),
        root: root,
        ownerId: ownerId,
      ).drain();
      return await queue.byClientId(clientId) == null;
    } finally {
      await queue.close();
    }
  }

  /// Retries queued photos for [addendumId] and returns whether any finished uploading.
  Future<bool> retry(String addendumId) async {
    final ownerId = KiviloAuth.instance.currentUser?.id;
    if (ownerId == null) return false;
    final root = await getApplicationSupportDirectory();
    final queue = CaptureQueue();
    try {
      await CaptureStore(queue: queue, root: root).reconcile(ownerId);
      if (KiviloAuth.instance.currentUser?.id != ownerId) return false;
      return await Uploader(
        queue: queue,
        backend: RoutingEvidenceBackend(_api.dio),
        root: root,
        ownerId: ownerId,
      ).drain();
    } finally {
      await queue.close();
    }
  }

  /// Purges local queued photos and capture files belonging to a discarded draft addendum.
  Future<void> clearDraftQueue(String addendumId) async {
    final ownerId = KiviloAuth.instance.currentUser?.id;
    if (ownerId == null) return;
    final root = await getApplicationSupportDirectory();
    final queueOwnerId = queueOwner(addendumId);
    final queue = CaptureQueue();
    try {
      final rows = await queue.forInspection(queueOwnerId, ownerId);
      for (final row in rows) {
        await queue.discardFile(root, row);
      }
      await queue.deleteForInspection(ownerId, queueOwnerId);
    } finally {
      await queue.close();
    }
  }

  /// Photos taken for each change that have not reached the draft yet, by entry id.
  Future<Map<String, int>> pending(
    String addendumId,
    Iterable<String> entryIds,
  ) async {
    final ownerId = KiviloAuth.instance.currentUser?.id;
    if (ownerId == null) return const {};
    final queue = CaptureQueue();
    try {
      return {
        for (final entryId in entryIds)
          entryId: (await queue.forRoom(entryId, ownerId))
              .where(
                (capture) => capture.inspectionId == queueOwner(addendumId),
              )
              .length,
      };
    } finally {
      await queue.close();
    }
  }
}
