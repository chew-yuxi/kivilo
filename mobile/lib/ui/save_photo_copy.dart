import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:gal/gal.dart';

import '../l10n/l10n.dart';

/// Export only when the agent asks. Report annotations and upload state stay in Kivilo.
class SavePhotoCopy extends StatefulWidget {
  const SavePhotoCopy({super.key, required this.bytes, this.onDark = false});
  final Future<Uint8List> Function() bytes;
  final bool onDark;

  @override
  State<SavePhotoCopy> createState() => _SavePhotoCopyState();
}

class _SavePhotoCopyState extends State<SavePhotoCopy> {
  bool _saving = false;
  bool _saved = false;

  Future<void> _save() async {
    if (_saving || _saved) return;
    setState(() => _saving = true);
    String message;
    try {
      final bytes = await widget.bytes();
      if (!mounted) return;
      await Gal.putImageBytes(
        bytes,
        name: 'Kivilo-${DateTime.now().microsecondsSinceEpoch}',
      );
      _saved = true;
      message = t.photoCopySaved;
    } on GalException catch (error) {
      message = switch (error.type) {
        GalExceptionType.permissionDenied => t.photoCopyPermission,
        GalExceptionType.notEnoughSpace => t.photoCopyStorage,
        _ => t.photoCopyFailed,
      };
    } catch (_) {
      message = t.photoCopyFailed;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
    }
  }

  @override
  Widget build(BuildContext context) => TextButton.icon(
    style: widget.onDark
        ? TextButton.styleFrom(
            backgroundColor: const Color(0xff27272a),
            foregroundColor: Colors.white,
            disabledForegroundColor: Colors.white70,
          )
        : null,
    onPressed: _saving || _saved ? null : _save,
    icon: Icon(_saved ? Icons.check : Icons.save_alt, size: 18),
    label: Text(
      _saved
          ? t.photoCopySaved
          : _saving
          ? t.saving
          : Platform.isIOS
          ? t.saveCopyPhotos
          : t.saveCopyGallery,
    ),
  );
}
