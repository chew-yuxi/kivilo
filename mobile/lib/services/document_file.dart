import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import '../l10n/l10n.dart';
import '../ui/photo_gallery_viewer.dart';
import 'api.dart';

/// Downloads a private signed document URL to a temporary file and opens it
/// natively in-app (QuickLook on iOS, native PDF viewer on Android), or opens
/// images directly in the full-screen swipeable viewer. This avoids bouncing
/// users to an external browser download prompt for attachment URLs.
class DocumentFile {
  DocumentFile({
    Dio? downloads,
    Future<Directory> Function()? temporaryDirectory,
    Future<OpenResult> Function(String path, {String? type, String? uti})?
    openLocalFile,
  }) : _downloads = downloads ?? Dio(),
       _temporaryDirectory = temporaryDirectory ?? getTemporaryDirectory,
       _openLocalFile = openLocalFile ?? _defaultOpen;

  // Plain client without auth headers: storage URLs carry their own signature.
  final Dio _downloads;
  final Future<Directory> Function() _temporaryDirectory;
  final Future<OpenResult> Function(String path, {String? type, String? uti})
  _openLocalFile;

  static Future<OpenResult> _defaultOpen(
    String path, {
    String? type,
    String? uti,
  }) => OpenFilex.open(path, type: type, uti: uti);

  static String _extensionFor(String fileName, String mimeType) {
    final lowerMime = mimeType.toLowerCase();
    if (lowerMime == 'application/pdf') return 'pdf';
    if (lowerMime == 'image/png') return 'png';
    if (lowerMime == 'image/webp') return 'webp';
    if (lowerMime == 'image/jpeg' || lowerMime == 'image/jpg') return 'jpg';
    final match = RegExp(r'\.([A-Za-z0-9]{1,6})$').firstMatch(fileName.trim());
    return match?.group(1)?.toLowerCase() ?? 'pdf';
  }

  static String? _utiFor(String mimeType) => switch (mimeType.toLowerCase()) {
    'application/pdf' => 'com.adobe.pdf',
    'image/jpeg' || 'image/jpg' => 'public.jpeg',
    'image/png' => 'public.png',
    'image/webp' => 'org.webmproject.webp',
    _ => null,
  };

  Future<File> download(
    String url, {
    required String fileName,
    required String mimeType,
  }) async {
    final root = await _temporaryDirectory();
    final folder = await Directory(
      '${root.path}/documents',
    ).create(recursive: true);
    final expired = DateTime.now().subtract(const Duration(days: 1));
    await for (final entry in folder.list()) {
      if (entry is Directory &&
          (await entry.stat()).modified.isBefore(expired)) {
        await entry.delete(recursive: true);
      }
    }
    final directory = await folder.createTemp('doc-');
    final ext = _extensionFor(fileName, mimeType);
    final stem = fileName
        .replaceFirst(RegExp(r'\.[^.]+$'), '')
        .replaceAll(RegExp(r'[^A-Za-z0-9 ._-]'), ' ')
        .trim();
    final safeName = stem.isEmpty ? 'Kivilo document' : stem;
    final file = File('${directory.path}/$safeName.$ext');
    try {
      await _downloads.download(url, file.path);
      if (mimeType.toLowerCase() == 'application/pdf') {
        final handle = await file.open();
        try {
          final header = await handle.read(5);
          if (header.length != 5 || String.fromCharCodes(header) != '%PDF-') {
            throw const FormatException('Document download is not a PDF');
          }
        } finally {
          await handle.close();
        }
      }
      return file;
    } catch (_) {
      await directory.delete(recursive: true);
      rethrow;
    }
  }

  Future<void> open(
    BuildContext context, {
    required String url,
    required String fileName,
    required String mimeType,
  }) async {
    if (mimeType.toLowerCase().startsWith('image/')) {
      if (!context.mounted) return;
      await openPhotoGallery(
        context,
        photos: [GalleryPhoto(url: url, title: fileName)],
        allowSaveCopy: true,
      );
      return;
    }
    final file = await download(url, fileName: fileName, mimeType: mimeType);
    final result = await _openLocalFile(
      file.path,
      type: mimeType,
      uti: _utiFor(mimeType),
    );
    if (result.type != ResultType.done) {
      throw ApiFailure(
        result.type == ResultType.noAppToOpen
            ? t.pdfNoViewer
            : t.pdfOpenFailed,
        null,
      );
    }
  }
}
