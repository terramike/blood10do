/* Local wasm helpers. These symbols link into the module. They are not host imports. */
#include <stdint.h>
#include <stddef.h>

static uint64_t g_handle = 0;

void blood10do_set_handle(uint64_t h) { g_handle = h; }

uint64_t blood10do_get_handle(void) { return g_handle; }

uint32_t blood10do_slice_ptr(const uint8_t *p, size_t n) {
    (void)n;
    return (uint32_t)(uintptr_t)p;
}
