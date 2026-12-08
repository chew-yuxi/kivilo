import 'dart:async';
import 'dart:convert';
import 'dart:io';

import '../l10n/l10n.dart';
import 'api_failure.dart';
import 'capture_backend.dart';
import 'capture_queue.dart';

/// Carries durable captures to storage and then the report. Every retry keeps the
/// same clientId, so an ambiguous network response can only resolve to one row.
class Uploader {
  Uploader({
    required this.queue,
    required this.backend,
    required this.root,
    required this.ownerId,
    this.uploadStallTimeout = const Duration(minutes: 5),
  }) {
    final transport = backend;
    if (transport is RoutingEvidenceBackend) transport.bindOwner(ownerId);
  }

  final CaptureQueue queue;
  final CaptureBackend backend;
  final Directory root;
  final String ownerId;
  final Duration uploadStallTimeout;

  bool _running = false;

  Future<bool> drain({DateTime Function()? clock}) async {
    if (_running) return false;
    _running = true;
    final now = clock ?? DateTime.now;
    var moved = false;
    final attempted = <int>{};
    try {
      while (true) {
        final capture = await queue.claimNext(
          now(),
          ownerId: ownerId,
          exclude: attempted,
        );
        if (capture == null) break;
        attempted.add(capture.id);
        if (await _carry(capture, now)) moved = true;
      }
      final attemptedEdits = <String>{};
      while (true) {
        final edit = await queue.claimNextRemoteEdit(
          now(),
          ownerId,
          exclude: attemptedEdits,
        );
        if (edit == null) break;
        attemptedEdits.add(edit.captureId);
        if (await _carryEdit(edit, now)) moved = true;
      }
    } finally {
      _running = false;
    }
    return moved;
  }

  Future<bool> _carryEdit(
    PendingRemoteEdit edit,
    DateTime Function() now,
  ) async {
    final leaseId = edit.leaseId!;
    final heartbeat = Timer.periodic(const Duration(minutes: 1), (_) {
      unawaited(queue.renewRemoteEditLease(edit.captureId, leaseId, now()));
    });
    try {
      while (true) {
        final current = await queue.remoteEdit(edit.captureId);
        if (current == null || current.leaseId != leaseId) return false;
        if (current.deleteRequested) {
          await backend.deleteCapture(current.inspectionId, current.captureId);
        } else {
          if (current.hasNote) {
            await backend.updateNote(
              current.inspectionId,
              current.captureId,
              current.note,
            );
          }
          if (current.hasAnnotations) {
            await backend.annotate(
              current.inspectionId,
              current.captureId,
              _decode(current.annotations),
            );
          }
        }
        if (await queue.finishRemoteEdit(current)) return true;
      }
    } catch (error) {
      await queue.failRemoteEdit(edit, plainError(error));
      return false;
    } finally {
      heartbeat.cancel();
    }
  }

  Future<bool> _carry(PendingCapture capture, DateTime Function() now) async {
    final leaseId = capture.leaseId!;
    var stalled = false;
    final heartbeat = Timer.periodic(const Duration(minutes: 1), (_) {
      if (!stalled) {
        unawaited(queue.renewLease(capture.id, leaseId, now()));
      }
    });
    try {
      var serverId = capture.uploadedId;
      if (serverId == null ||
          (!capture.registrationItemApplied && !capture.deleteRequested)) {
        final clientId = capture.clientId;
        if (clientId == null) {
          // Rows created by an old client before account isolation cannot be safely
          // sent under a different user's bearer token.
          throw StateError('Capture has no owner-safe upload identity.');
        }
        late final String storagePath;
        late final PendingCapture prepared;
        if (capture.registrationPrepared && capture.storagePath != null) {
          reportEvidenceSync(
            clientId,
            EvidenceSyncStage.registering,
            progress: 1,
          );
          // A prior registration may already have succeeded even though its HTTP
          // response was lost. Retry that same call before asking for a new upload
          // token: issuing tokens is forbidden after countersignature, but returning
          // the existing capture by clientId is still safe and supported. This also
          // rechecks a previously refused item link without resending the bytes.
          storagePath = capture.storagePath!;
          prepared = capture;
        } else {
          final file = File('${root.path}/${capture.relativePath}');
          reportEvidenceSync(
            clientId,
            EvidenceSyncStage.preparing,
            progress: 0,
          );
          // Credentials expire, so mint one for each upload attempt. The backend
          // returns the same path and checks whether the object already exists.
          final credential = await backend.uploadUrl(
            capture.inspectionId,
            capture.roomId,
            capture.filename,
            clientId,
            mimeType: capture.mimeType,
            sizeBytes: capture.sizeBytes,
          );
          storagePath = credential.storagePath;
          await queue.setStoragePath(capture.id, leaseId, storagePath);
          if (!credential.alreadyUploaded) {
            if (!await file.exists()) {
              throw ApiFailure(
                t.fileMissing,
                null,
              );
            }
            reportEvidenceSync(
              clientId,
              EvidenceSyncStage.uploading,
              progress: 0,
            );
            await _putBytesWithStallWatchdog(
              clientId: clientId,
              run: () => backend.putBytes(
                credential.signedUrl!,
                file,
                capture.mimeType,
                clientId,
              ),
              onStall: () {
                stalled = true;
                heartbeat.cancel();
              },
            );
          }
          prepared = await queue.prepareRegistration(capture.id, leaseId);
        }
        reportEvidenceSync(
          clientId,
          EvidenceSyncStage.registering,
          progress: 1,
        );
        final registered = await backend.registerCapture(
          inspectionId: capture.inspectionId,
          roomId: capture.roomId,
          kind: capture.kind,
          storagePath: storagePath,
          clientId: clientId,
          mimeType: capture.mimeType,
          sizeBytes: capture.sizeBytes,
          durationSec: capture.durationSec,
          itemId: capture.itemId,
          note: prepared.registrationNote,
          annotations: _decode(prepared.registrationAnnotations),
        );
        serverId = registered.id;
        await queue.markUploaded(
          capture.id,
          serverId,
          leaseId: leaseId,
          annotationsApplied: registered.annotationsApplied,
          itemApplied: registered.itemApplied,
        );
      }

      // Snapshot just before each remote hand-over. A concurrent note or annotation
      // edit keeps the row in SQLite and makes the loop send the new version too.
      while (true) {
        if (capture.clientId != null) {
          reportEvidenceSync(
            capture.clientId!,
            EvidenceSyncStage.finalizing,
            progress: 1,
          );
        }
        final current = await queue.byId(capture.id);
        if (current == null || current.leaseId != leaseId) return false;
        if (current.deleteRequested) {
          await backend.deleteCapture(capture.inspectionId, serverId);
        } else {
          if (!current.registrationItemApplied) {
            throw ApiFailure(
              t.inventoryLinkFailed,
              null,
            );
          }
          // Unchanged late evidence may register after Send for Signature, when
          // report edits are frozen. Only a change since registration needs PATCH.
          final sentNote = current.note;
          if (sentNote != current.registrationNote) {
            await backend.updateNote(
              capture.inspectionId,
              serverId,
              sentNote,
            );
            await queue.confirmRemoteNote(
              capture.id,
              sentNote,
              leaseId: leaseId,
            );
          }
          final sentAnnotations = current.annotations;
          final marksNeedSending = current.registrationAnnotationsApplied
              ? sentAnnotations != current.registrationAnnotations
              : sentAnnotations != null;
          if (marksNeedSending) {
            await backend.annotate(
              capture.inspectionId,
              serverId,
              _decode(sentAnnotations),
            );
            await queue.confirmRemoteAnnotations(
              capture.id,
              sentAnnotations,
              leaseId: leaseId,
            );
          }
        }

        final finished = await queue.finishIfUnchanged(current, leaseId);
        if (finished == null) continue;
        await queue.discardFile(root, finished);
        if (capture.clientId != null) {
          reportEvidenceSync(
            capture.clientId!,
            EvidenceSyncStage.complete,
            progress: 1,
          );
        }
        return true;
      }
    } catch (error) {
      if (capture.clientId != null) {
        reportEvidenceSync(capture.clientId!, EvidenceSyncStage.failed);
      }
      await queue.recordFailure(
        capture.id,
        plainError(error),
        leaseId: leaseId,
      );
      return false;
    } finally {
      heartbeat.cancel();
    }
  }

  Future<void> _putBytesWithStallWatchdog({
    required String clientId,
    required Future<void> Function() run,
    required void Function() onStall,
  }) async {
    final stalled = Completer<void>();
    Timer? timer;
    void resetTimer() {
      timer?.cancel();
      timer = Timer(uploadStallTimeout, () {
        onStall();
        if (!stalled.isCompleted) {
          stalled.completeError(ApiFailure.noConnection);
        }
      });
    }
    resetTimer();
    final updates = evidenceSyncUpdates.listen((update) {
      if (update.clientId == clientId &&
          update.stage == EvidenceSyncStage.uploading) {
        resetTimer();
      }
    });
    final transfer = run();
    // Avoid an unhandled async error if putBytes fails later after stall already aborted wait.
    unawaited(transfer.catchError((Object _, StackTrace _) {}));
    try {
      await Future.any([transfer, stalled.future]);
    } finally {
      timer?.cancel();
      await updates.cancel();
    }
  }

  static Map<String, dynamic>? _decode(String? json) =>
      json == null ? null : jsonDecode(json) as Map<String, dynamic>;
}
