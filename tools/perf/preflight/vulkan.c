// Standalone Linux x86-64 Vulkan 1.0 ABI probe. No SDK or surface needed.
// Only exit codes leave this process. The launcher pins one local ICD.
// https://docs.vulkan.org/refpages/latest/refpages/source/VkInstanceCreateInfo.html
#include <dlfcn.h>
#include <stdint.h>
#include <string.h>

typedef uint32_t U32;
typedef void *Handle;
typedef struct {
    U32 type;
    const void *next;
    U32 flags;
    const void *application;
    U32 layer_count;
    const char **layers;
    U32 extension_count;
    const char **extensions;
} InstanceInfo;
// VkPhysicalDeviceProperties has a fixed ABI. Reserve aligned storage for
// the entire structure (824 bytes on LP64), inspect only its integer prefix.
typedef struct {
    U32 api, driver, vendor, device, type;
    uint64_t rest[128];
} Properties;
typedef struct {
    U32 flags, count, timestamp_bits, granularity[3];
} Queue;

_Static_assert(sizeof(InstanceInfo) == 64 && sizeof(Queue) == 24, "requires Linux LP64");

static int inspect(Handle loader, Handle instance) {
    int (*enumerate)(Handle, U32 *, Handle *) = dlsym(loader, "vkEnumeratePhysicalDevices");
    void (*properties)(Handle, Properties *) = dlsym(loader, "vkGetPhysicalDeviceProperties");
    void (*families)(Handle, U32 *, Queue *) = dlsym(loader, "vkGetPhysicalDeviceQueueFamilyProperties");
    if (!enumerate || !properties || !families) return 11;
    Handle devices[16];
    U32 count = 16;
    if (enumerate(instance, &count, devices) != 0 || count > 16) return 13;
    if (!count) return 14;
    if (count != 1) return 15;
    Properties gpu = {0};
    properties(devices[0], &gpu);
    if (gpu.type == 4) return 16; // CPU
    if (gpu.vendor != 0x10de || gpu.type != 2) return 17; // require NVIDIA discrete
    U32 n = 32;
    Queue queues[32];
    families(devices[0], &n, queues);
    for (U32 i = 0; i < n && i < 32; ++i)
        if (queues[i].count && (queues[i].flags & 1)) return 0; // VK_QUEUE_GRAPHICS_BIT
    return 18;
}

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    int system_loader = strcmp(argv[1], "system") == 0;
    Handle loader = dlopen(system_loader ? "/usr/lib/x86_64-linux-gnu/libvulkan.so.1"
                                        : "./lib/libvulkan.so.1", RTLD_NOW | RTLD_LOCAL);
    if (!loader) return 10;
    int (*create)(const InstanceInfo *, const void *, Handle *) = dlsym(loader, "vkCreateInstance");
    void (*destroy)(Handle, const void *) = dlsym(loader, "vkDestroyInstance");
    if (!create || !destroy) return 11;
    if (system_loader || !strcmp(argv[1], "bundle")) return 0;
    if (strcmp(argv[1], "enumerate")) return 1;
    const InstanceInfo info = {.type = 1}; // VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO
    Handle instance = 0;
    if (create(&info, 0, &instance) != 0 || !instance) return 12;
    int status = inspect(loader, instance);
    destroy(instance, 0);
    return status;
}
