import 'dart:async';

import 'package:path_provider/path_provider.dart';

import 'api.dart';
import 'capture_backend.dart';
import 'capture_queue.dart';
import 'capture_store.dart';
import 'kivilo_auth.dart';
import 'uploader.dart';

Future<void> _resumeChain = Future<void>.value();

/// Reconcile camera files and native transfers whenever the app starts or resumes.
/// Serialized across auth state changes and aborted if the active account switches.
Future<List<String>> resumePendingCaptures() {
  final previous = _resumeChain;
  final gate = Completer<void>();
  _resumeChain = gate.future;
  return () async {
    await previous;
    try {
      final ownerId = KiviloAuth.instance.currentUser?.id;
      if (ownerId == null) return const <String>[];
      final root = await getApplicationSupportDirectory();
      if (KiviloAuth.instance.currentUser?.id != ownerId) {
        return const <String>[];
      }
      final queue = CaptureQueue();
      try {
        final unresolved =
            await CaptureStore(queue: queue, root: root).reconcile(ownerId);
        if (KiviloAuth.instance.currentUser?.id != ownerId) {
          return const <String>[];
        }
        await Uploader(
          queue: queue,
          backend: RoutingEvidenceBackend(Api().dio),
          root: root,
          ownerId: ownerId,
        ).drain();
        return unresolved;
      } finally {
        await queue.close();
      }
    } finally {
      if (!gate.isCompleted) gate.complete();
    }
  }();
}
