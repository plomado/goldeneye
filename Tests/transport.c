#include "Channel.h"
#include <stdio.h>
#include <errno.h>
#include <assert.h>
#include <unistd.h>
#include <string.h>
#include <sys/wait.h>
#include <sys/socket.h>
int main(int argc,char **argv){
    assert(argc==2);
    GEFrame a=ge_frame(-1440,40,1440,850,0,0);
    assert(a.x==-52 && a.y==437 && a.height==56);
    for(int d=0;d<7;d++)for(int i=0;i<=1;i++){
        GEFrame f=ge_frame(1920,-130,1024,760,d,i);
        assert(f.x+f.width==2944 && f.width<=1024 && f.height<=760);
        if(d==1)assert(f.width==64 && f.height==760);
        if(d==4 && !i)assert(f.width==880);
        if(d==6 && i)assert(f.width==994);
    }
    int pair[2];assert(!pipe(pair));
    char buf[2048]={0};
    assert(ge_send(pair[1],"refresh",7)==0);
    assert(ge_receive(pair[0],buf,sizeof(buf))==7 && !memcmp(buf,"refresh",7));
    uint32_t n=99999;assert(write(pair[1],&n,4)==4);
    assert(ge_receive(pair[0],buf,sizeof(buf))<0);
    close(pair[0]);close(pair[1]);
    puts("PASS 14 display/width combinations, left display eye, pipe framing and oversized frame refusal");
    int server=ge_listen(),in[2],out[2];
#ifndef __APPLE__
    if(server<0 && errno==EPERM){puts("SKIP Unix socket relay round trip (sandbox denies AF_UNIX)");return 0;}
#endif
    if(server<0){perror("ge_listen");return 1;}
    assert(server>=0 && !pipe(in) && !pipe(out));
    pid_t child=fork();
    assert(child>=0);
    if(!child){
        close(server);close(in[1]);close(out[0]);dup2(in[0],0);dup2(out[1],1);
        execl(argv[1],argv[1],"chrome-extension://fixture/",(char *)NULL);_exit(1);
    }
    close(in[0]);close(out[1]);
    int fd=ge_accept(server);assert(fd>=0);
    assert(ge_send(fd,"refresh",7)==0);
    assert(ge_receive(out[0],buf,sizeof(buf))==7 && !memcmp(buf,"refresh",7));
    assert(ge_send(in[1],"snapshot",8)==0);
    assert(ge_receive(fd,buf,sizeof(buf))==8 && !memcmp(buf,"snapshot",8));
    close(in[1]);close(out[0]);ge_close(fd);int status;
    assert(waitpid(child,&status,0)==child && status==0);
    puts("PASS socket relay round trip");
}
