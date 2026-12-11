/* CUPE integration, AGPL-3.0-or-later. Uses upstream PDF writer unchanged. */
#ifndef CUPE_STREAM_OUTPUT_H
#define CUPE_STREAM_OUTPUT_H
#include "mupdf/fitz.h"
#include "mupdf/pdf.h"
#include <stdint.h>
typedef int (*cupe_sink_fn)(void *, const unsigned char *, size_t, int64_t);
typedef struct { cupe_sink_fn write; void *user; int64_t pos, limit; } cupe_sink;
static void cupe_output_write(fz_context *ctx, void *opaque, const void *data, size_t n)
{
    cupe_sink *s = opaque; const unsigned char *p = data;
    if (n > (uint64_t)(s->limit - s->pos)) fz_throw(ctx,FZ_ERROR_LIMIT,"CUPE output size limit");
    while (n) {
        size_t take = n > 65536 ? 65536 : n;
        if (!s->write(s->user,p,take,s->pos)) fz_throw(ctx,FZ_ERROR_GENERIC,"CUPE output write failed");
        s->pos += take; p += take; n -= take;
    }
}
static int64_t cupe_output_tell(fz_context *ctx, void *opaque) { (void)ctx; return ((cupe_sink *)opaque)->pos; }
static void cupe_write_pdf(fz_context *ctx,pdf_document *doc,cupe_sink *s,int effort)
{
    fz_output *out = NULL; pdf_write_options opts = pdf_default_write_options;
    if (!s || !s->write || s->pos != 0 || s->limit < 5 || (effort != 0 && effort != 100)) fz_throw(ctx,FZ_ERROR_ARGUMENT,"CUPE invalid output configuration");
    if (pdf_needs_password(ctx,doc) || !pdf_is_null(ctx,pdf_dict_gets(ctx,pdf_trailer(ctx,doc),"Encrypt")) || pdf_was_repaired(ctx,doc)) fz_throw(ctx,FZ_ERROR_ARGUMENT,"CUPE encrypted/repaired source");
    opts.do_compress=1; opts.do_garbage=4; opts.do_use_objstms=1; opts.compression_effort=effort; opts.do_encrypt=PDF_ENCRYPT_KEEP;
    fz_var(out);
    fz_try(ctx) {
        out=fz_new_output(ctx,0,s,cupe_output_write,NULL,NULL); out->tell=cupe_output_tell;
        pdf_write_document(ctx,doc,out,&opts); fz_close_output(ctx,out);
    } fz_always(ctx) { fz_drop_output(ctx,out); } fz_catch(ctx) { fz_rethrow(ctx); }
}
#endif
