// Local, per-user Chrome Native Messaging transport. No TCP, files of tab data or shell.
#include "Channel.h"
#include <fcntl.h>
#include <sys/time.h>
#include <sys/stat.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <signal.h>
#include <string.h>
#include <poll.h>
#include <sys/file.h>

static int address(struct sockaddr_un *a) {
    const char *home = getenv("HOME");
    if (!home || home[0] != '/') return -1;
    char dir[sizeof(a->sun_path)];
    int n = snprintf(dir,sizeof(dir),"%s/Library/Caches/GoldenEyeIPC",home);
    if (n <= 0 || (size_t)n >= sizeof(dir)) return -1;
    if (mkdir(dir,0700) && errno != EEXIST) return -1;
    struct stat st;
    if (lstat(dir,&st) || !S_ISDIR(st.st_mode) || st.st_uid != getuid() ||
        (st.st_mode & 077)) return -1;
    memset(a,0,sizeof(*a));
    a->sun_family=AF_UNIX;
#ifdef __APPLE__
    a->sun_len=sizeof(*a);
#endif
    n=snprintf(a->sun_path,sizeof(a->sun_path),"%s/tabs",dir);
    return n>0 && (size_t)n<sizeof(a->sun_path) ? 0 : -1;
}
static int peer_ok(int fd) {
#ifdef __APPLE__
    uid_t uid; gid_t gid;
    return !getpeereid(fd,&uid,&gid) && uid==getuid();
#else
    (void)fd; return 1; // Linux fixture only, private directory
#endif
}
int ge_listen(void) {
    struct sockaddr_un a;
    if (address(&a)) return -1;
    char path[sizeof(a.sun_path)+8];
    snprintf(path,sizeof(path),"%s.lock",a.sun_path);
    int lockfd=open(path,O_RDWR|O_CREAT|O_NOFOLLOW,0600);
    if (lockfd<0) return -1;
    if (flock(lockfd,LOCK_EX|LOCK_NB)) { close(lockfd); return -1; }
    // Keep this lock for the lifetime of the app.
    signal(SIGPIPE,SIG_IGN);
    int fd=socket(AF_UNIX,SOCK_STREAM,0);
    if(fd<0) { close(lockfd); return -1; }
    unlink(a.sun_path);
    if (fd<0 || bind(fd,(struct sockaddr *)&a,sizeof(a)) || listen(fd,8)) {
        if (fd>=0) close(fd);
        close(lockfd); return -1;
    }
    return fd;
}
int ge_accept(int listener) {
    int fd=accept(listener,NULL,NULL);
    if (fd>=0 && !peer_ok(fd)) { close(fd); return -1; }
    if (fd>=0) {
        struct timeval timeout={2,0};
        setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&timeout,sizeof(timeout));
    }
    return fd;
}
static int exact(int fd,void *bytes,size_t total,int sending) {
    char *p=bytes;
    while(total) {
        ssize_t n=sending ? write(fd,p,total) : read(fd,p,total);
        if(n<0 && errno==EINTR) continue;
        if(n<=0) return -1;
        total-=n; p+=n;
    }
    return 0;
}
int ge_receive(int fd,void *buffer,int capacity) {
    uint32_t n;
    if(exact(fd,&n,4,0) || !n || n>(uint32_t)capacity || exact(fd,buffer,n,0)) return -1;
    return (int)n;
}
int ge_send(int fd,const void *buffer,int count) {
    if(count<=0 || count>1048576 || exact(fd,&count,4,1)) return -1;
    return exact(fd,(void *)buffer,(size_t)count,1);
}
void ge_close(int fd) { close(fd); }
#ifdef RELAY
int main(int argc,char **argv) {
    if(argc<2 || strcmp(argv[1],"chrome-extension://" EXTENSION_ID "/")) return 1;
    signal(SIGPIPE,SIG_IGN);
    struct sockaddr_un a;
    if(address(&a)) return 2;
    int fd;
    for (;;) {
        fd=socket(AF_UNIX,SOCK_STREAM,0);
        if(fd<0) return 3;
        if(!connect(fd,(struct sockaddr *)&a,sizeof(a))) break;
        close(fd);
        struct pollfd input={STDIN_FILENO,POLLIN,0};
        if(poll(&input,1,1300)!=0) return 0;
    }
    if(!peer_ok(fd)) return 4;
    struct pollfd pair[2]={{STDIN_FILENO,POLLIN,0},{fd,POLLIN,0}};
    char buffer[32768];
    while(poll(pair,2,-1)>0) {
        for(int i=0;i<2;i++) if(pair[i].revents) {
            ssize_t n=read(pair[i].fd,buffer,sizeof(buffer));
            if(n<=0 || exact(i?STDOUT_FILENO:fd,buffer,n,1)) return 0;
        }
    }
    return 0;
}
#endif
