/* Native harness helpers. Linked into the cdylib. Not a host import. */
#include <stdint.h>
#include <stddef.h>

static uint64_t g_handle = 0;

void sst_set_handle(uint64_t h) { g_handle = h; }

uint64_t sst_get_handle(void) { return g_handle; }
