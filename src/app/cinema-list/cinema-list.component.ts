import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Title, Meta } from '@angular/platform-browser';
import { HttpClient } from '@angular/common/http';
import { catchError, EMPTY, forkJoin, map, of } from 'rxjs';
import { Cinema } from '../shared/models';
import { EncodingCine } from '../shared/common/encoding';
import { isSameCalendarDate } from '../shared/common/date';

@Component({
  selector: 'app-cinema-list',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './cinema-list.component.html',
  styleUrl: './cinema-list.component.css'
})
export class CinemaListComponent extends EncodingCine implements OnInit {
  cinemas: Cinema[] = [];

  selectedCity: string | null = null;
  cinemaConfig: { [key: string]: { enabled: boolean; web: string } } = {};
  currentYear = new Date().getFullYear();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private http: HttpClient,
    private title: Title,
    private meta: Meta,
    private changeDetectorRef: ChangeDetectorRef
  ) {
    super();
  }

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      this.selectedCity = params.get('city');
      if (this.selectedCity) {
        this.title.setTitle(`Cines en ${this.selectedCity} - Cinema Bo`);
        this.meta.updateTag({ name: 'description', content: `Explora la cartelera y los cines de ${this.selectedCity}. Encuentra funciones, horarios y estrenos.` });
        this.meta.updateTag({ property: 'og:title', content: `Cines en ${this.selectedCity} - Cinema Bo` });
        this.meta.updateTag({ property: 'og:description', content: `Explora la cartelera y los cines de ${this.selectedCity}. Encuentra funciones, horarios y estrenos.` });

        this.fetchCinemas(this.selectedCity);
      }
    });
  }

  private fetchCinemas(city: string) {
    // Load cinema config first
    this.http.get<{ [key: string]: { enabled: boolean; web: string } }>('/cinema-config.json').pipe(
      catchError(error => {
        console.error('Error loading cinema config:', error);
        return of({});
      })
    ).subscribe(config => {
      this.cinemaConfig = config;
      console.log('Cinema config loaded:', this.cinemaConfig);
      this.loadCinemas(city);
    });
  }

  private loadCinemas(city: string) {
    const enabledIds = Object.entries(this.cinemaConfig)
      .filter(([, config]) => config.enabled)
      .map(([key]) => Number(key))
      .filter(id => !isNaN(id))
      .sort((a, b) => a - b);

    let needsRemoteData = !localStorage.getItem('peliculas');

    enabledIds.forEach(fileIndex => {
      try {
        const storedData = localStorage.getItem('cine_' + fileIndex);
        if (!storedData) {
          needsRemoteData = true;
          return;
        }

        const data = JSON.parse(this.decodificarBase64(storedData));
        if (this.isDataCurrent(data)) {
          this.processCinemaData(data, fileIndex, city);
        } else {
          needsRemoteData = true;
        }
      } catch (error) {
        console.error(`Error parsing stored data for cine_${fileIndex}:`, error);
        needsRemoteData = true;
      }
    });

    if (needsRemoteData) {
      this.fetchRemoteCinemas(city);
    }
  }

  private isDataCurrent(data: any): boolean {
    if (!data || !data.fecha) {
      return false; // Si no hay fecha, consideramos que no es actual
    }

    return isSameCalendarDate(data.fecha);
  }
  private fetchRemoteCinemas(city: string) {
    const enabledIds = Object.keys(this.cinemaConfig)
      .filter(id => this.cinemaConfig[id]?.enabled)
      .map(id => Number(id))
      .filter(id => !isNaN(id))
      .sort((a, b) => a - b);

    if (enabledIds.length > 0) {
      this.fetchRemoteCinemasByIds(enabledIds, 0, city);
      this.loadPeliculasData();
      return;
    }

    let fileIndex = 1;
    const fetchremote = () => {
      this.http.get<any>(`/${fileIndex}.json`).pipe(
        catchError(error => {
          if (error.status === 404) {
            return EMPTY; // Stop fetching on 404
          }
          console.error(`Error fetching /${fileIndex}.json:`, error);
          return of(null);
        })
      ).subscribe(data => {
        if (data) {
          this.processCinemaData(data, fileIndex, city);
          localStorage.setItem('cine_' + fileIndex, this.codificarBase64(JSON.stringify(data)));
          fileIndex++;
          fetchremote();
        }
      });
    }
    fetchremote();
    this.loadPeliculasData();
  }

  private fetchRemoteCinemasByIds(ids: number[], index: number, city: string) {
    if (index >= ids.length) {
      return;
    }

    const fileIndex = ids[index];
    this.http.get<any>(`/${fileIndex}.json`).pipe(
      catchError(error => {
        if (error.status === 404) {
          console.warn(`Active config says /${fileIndex}.json should exist, but it returned 404. Continuing.`);
          return of(null);
        }
        console.error(`Error fetching /${fileIndex}.json:`, error);
        return of(null);
      })
    ).subscribe(data => {
      if (data) {
        this.processCinemaData(data, fileIndex, city);
        localStorage.setItem('cine_' + fileIndex, this.codificarBase64(JSON.stringify(data)));
      }
      this.fetchRemoteCinemasByIds(ids, index + 1, city);
    });
  }
  private processCinemaData(data: any, fileIndex: number, city: string) {
    if (data && data.ciudades) {
      let cinemaname = data.cine || 'Unknown Cinema';
      console.log("cinemaname ", cinemaname);
      // Check if cinema is enabled in config
      if (this.cinemaConfig[fileIndex.toString()]?.enabled === false) {
        console.log('Skipping disabled cinema:', fileIndex, cinemaname);
        return; // Skip disabled cinemas
      }
      data.ciudades.map((cityData: any) => {
        if (cityData.ciudad.toLowerCase().startsWith(city.toLowerCase())) {
          let cinema: Cinema = {
            id: fileIndex,
            name: cinemaname
          };
          const existingCinema = this.cinemas.find(c => c.name === cinema.name);
          if (!existingCinema) {
            this.cinemas.push(cinema);
          }
        }
      });
      this.changeDetectorRef.markForCheck();
    }
  }

  goBack() {
    // Limpiar la ciudad guardada para mostrar la lista de ciudades
    localStorage.removeItem('selected_city');
    this.router.navigate(['/']);
  }
  loadPeliculasData() {
    // Check localStorage first
    const storedPeliculas = localStorage.getItem('peliculas');
    if (storedPeliculas) {
      try {
        const data = JSON.parse(this.decodificarBase64(storedPeliculas));
        // Verificar si alguna película tiene fecha actual
        const hasCurrentData = data.some((pelicula: any) => this.isDataCurrentFromArray(pelicula));

        if (hasCurrentData) {
          console.log('Peliculas data is current, using localStorage');
          return; // Los datos están actuales, no necesitamos recargar
        } else {
          console.log('Peliculas data is outdated, fetching from remote...');
        }
      } catch (error) {
        console.error('Error parsing stored peliculas data:', error);
      }
    }

    // Cargar desde remoto si no hay datos o están desactualizados
    this.http.get<any>('/peliculas.json').pipe(
      catchError(error => {
        console.error('Error fetching peliculas.json:', error);
        return EMPTY;
      })
    ).subscribe(data => {
      if (data) {
        localStorage.setItem('peliculas', this.codificarBase64(JSON.stringify(data)));
      }
    });
  }

  private isDataCurrentFromArray(item: any): boolean {
    if (!item || !item.fecha) {
      return false;
    }

    return isSameCalendarDate(item.fecha);
  }
}
