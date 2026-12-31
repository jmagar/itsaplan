'use client';

import type { DocumentPlaces, DocumentScope } from '@/utils/documentExtensions';

const NONE: DocumentPlaces = { places: [], pending: false };

// This instance adds no place to the Docs rail. The hosted build returns its own places for the
// Docs of a project or of the workspace.
export default function useDocumentPlaces(_scope: DocumentScope): DocumentPlaces {
  return NONE;
}
