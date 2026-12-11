
# SharelyVSS

SharelyVSS is a browser-based file sharing tool. One person creates a room, the other joins it with a code or a link, and the files go straight from one browser to the other. Nothing gets uploaded anywhere.

<div align="center">
  <img src="https://i.postimg.cc/QNnm3N0W/Sharely-VSS.png" alt="SharelyVSS" width="220" />
  <p>Connect. Share. Done.</p>
  <img src="https://img.shields.io/badge/Star%20The-Project!-blue?style=plastic" alt="Star The">
  <img src="https://img.shields.io/badge/Built%20By-Gokul%20%3A)-important?style=plastic" alt="Built By">
  [Try It Now]([https://example.com](https://sharelyvss.sciencegokul48.workers.dev))

</div>

---


## The idea

I wanted a simple way to send a file to someone without signing up for anything or waiting on an upload. Most of the time it means emailing yourself, putting it on a cloud drive, or installing an app on both ends. SharelyVSS puts that in one tab. You make a room, send the code, and drop your files in.

The goal was to keep it as plain as possible. Two people, one room, a direct connection, and a queue that shows what is being sent.

## Problems and struggles

My  biggest challenge was WebRTC. A direct connection depends on the network and some networks just wont allow one. Strict firewalls and some mobile carriers need a TURN relay, so I added support for one and made the app say so when a connection fails instead of pretending it worked

Large files were the next problem. Loading a whole file into memory crashes the tab, so files are sent in small chunks and the sender slows down when the data channel gets full, Getting the progrress bar to show what was actually received and not just what was queued took a few tries. Deploying SharelyVSS to Cloudflare Workers took a few tries as it took lot of time to figure out wrangler and origin endpoints.

The signaling side had its own issues. Rooms have to expire, only two people can be in one, and the host and guest leaving at slightly different moments caused a bug where the host got stuck on a dead screen. There were also some Cloudflare Worker and Durable Object issues

## Tech stack

React — building the user interface and components

Vite — development environment and production builds

JavaScript — application logic and file transfer

Lucide React — interface icons

WebRTC — direct connection between the two browsers

RTCDataChannel — sending the file data

WebSocket — signaling while the two browsers find each other

Cloudflare Workers — the signaling service and hosting

Durable Objects — one per room, handles joining and expiry

File API — reading files from the user's device

Blob API — putting received files back together for download

Canva - Logo

## AI - DISCLOSURE
AI was used to debug some critical errors that i could not find a solution for online ( AI usage was less than 1 hour)

## Credits
* Special thanks to Traversy Media's WebRTC course (4+ Hours) available on Youtube

* Website Design and Layout were inspired from (https://minimal.gallery/) and (https://www.awwwards.com/websites)

## What it does

- **Create a room** — get a private code and a link to share with one other person
- **Join by code or link** — paste the code or open the link and you are in
- **Direct connection** — files go from browser to browser and are encrypted in transit by WebRTC
- **Drag and drop** — add one or many files and remove any before sending
- **Large files** — sent in chunks so big files do not fill up your memory
- **Transfer queue** — live progress for every file, with cancel on each one
- **Download** — the receiver downloads each file once it has fully arrived
- **Room expiry** — a room nobody joins closes after 5 minutes
- **Local processing** — files stay in the browser and are never stored on a server

## Using SharelyVSS

1. Open SharelyVSS and press Create room
2. Send the code or the link to the other person
3. Once they join and it says Connected, drop in the files you want to send
4. Watch the progress in the transfers list
5. The other person downloads the files as they finish

A direct connection depends on both networks. Try a different network if it failss

## Local development

### Requirements

- Node.js 20+
- npm
- A free Cloudflare account, only if you want to deploy it

### Setup

Clone the repository and install its dependencies:

```bash
git clone https://github.com/Grainlet/SharelyVSS.git
cd SharelyVSS
npm install
```

Build the frontend and start the local signaling worker:

```bash
npm run build
npm run dev:worker
```

Open the printed address, usually `http://localhost:8787`, in two browser windows to try it out.

### Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run dev:worker` | Run the signaling worker locally. |
| `npm run build` | Create the production build in `dist/`. |
| `npm run preview` | Preview the production build locally. |
| `npm run deploy` | Build and deploy to Cloudflare Workers. |

---


<table>
  <tr>
    <td width="50%">
      <img src="https://i.postimg.cc/kMhsmMfW/Home.png" alt="SharelyVSS Home" width="100%">
      <p align="center">Home Page</p>
    </td>
    <td width="50%">
      <img src="https://i.postimg.cc/Y2yRH2b4/features.png" alt="SharelyVSS Features" width="100%">
      <p align="center">Features</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="https://i.postimg.cc/h43sB4pT/ROOM.png" alt="SharelyVSS Room" width="100%">
      <p align="center">Room</p>
    </td>
    <td width="50%">
      <img src="https://i.postimg.cc/fWgCNWBd/Transfer-completed.png" alt="SharelyVSS Transfers" width="100%">
      <p align="center">Transfers</p>
    </td>
  </tr>
</table>


---

<div align="center">
  Made by <a href="https://github.com/Grainlet">Gokul :)</a>
  <br />
  <a href="https://github.com/Grainlet/SharelyVSS">GitHub repository</a>
</div>
