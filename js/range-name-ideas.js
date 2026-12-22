/* ============================================================
   RANGE NAME IDEAS (#ranges, user 18-Dec-2026)
   The pool the Range Name Checker picks its three suggestions from: names that start with
   what the buyer has typed and are still free (not in the item data, not claimed, not one
   letter away from either). Hand-picked European given names, non-Arab places, trees, flowers,
   stones, landscape and Italian / French / Latin / Nordic words.
   Rule from the user: never suggest an Arabic name. Also left out on purpose: Arabic-origin
   words, Arab places, religious and prophet names, wine and spirit names, brand names, and
   words that sound rude or unlucky in Arabic. To stop a name being suggested, delete it here.
   ============================================================ */
const RN_IDEAS = (
  'Aachen Aalborg Aarau Aarhus Aarne Abbeville Aberaeron Aberdeen Aberdovey Aberfeldy Abergavenny Abete Abigail ' +
  'Abisko Abruzzo Acacia Acer Achill Achille Acqua Acqui Ada Adagio Adalbert Adalyn Adare Adela Adelaide ' +
  'Adelboden Adele Adelia Adelina Adeline Adelmo Adolfo Adrian Adriana Adriano Adrigole Aelfric Aerin Aero ' +
  'Aesculus Agata Agate Agatha Agave Agde Agen Agnes Agneta Agordo Agostino Agrigento Ahlbeck Aidan Aileen Ailsa ' +
  'Aine Ainsley Aire Airlie Aisling Aix Ajaccio Akureyri Alabaster Alain Aland Alassio Alba Alban Albany ' +
  'Alberobello Alberto Albi Albin Albrecht Aldeburgh Alder Aldo Aleida Aleksander Alencon Alenka Alessandra ' +
  'Alessandro Alessia Alessio Alesund Alexa Alexandra Alexei Alfie Alfonso Alfred Alfriston Alice Alicia Alingsas ' +
  'Alistair Alkmaar Allegra Allegro Allihies Allium Alnus Alnwick Aloe Alois Alonso Alpaca Alpbach Alsace Alta ' +
  'Altaussee Altenburg Alto Alva Alvaro Alvina Alyssa Alyssum Amabel Amabile Amalfi Amalia Amanda Amaranth Amberg ' +
  'Ambleside Amboise Ambrose Ameland Amelia Amelie Amerigo Amersfoort Amersham Amethyst Amherst Amiens Amore ' +
  'Amsterdam Anabel Anastasia Anatole Ancenis Ancona Andalsnes Andante Andenes Andermatt Anders Andesite Andre ' +
  'Andrea Andreas Anduze Anemone Angers Angora Angus Anika Anita Anja Anjou Annabel Annalise Annapolis Annecy ' +
  'Anneke Annette Annika Annonay Annot Ansel Anselm Ansouis Anstruther Antero Antibes Antigua Antje Anton ' +
  'Antonella Antonia Antonio Antrim Antwerp Anzio Aosta Appenzell Apple Appleby Aquamarine Aquila Aquileia ' +
  'Aquitaine Aragon Arbois Arbor Arbour Arbroath Arcachon Arch Archie Arco Arctic Ardmore Arendal Arezzo Ari Aria ' +
  'Ariane Arietta Arlberg Arles Arlette Arlo Arlon Armand Armando Armonia Arne Arnhem Arnica Arno Arnold Arnside ' +
  'Arnstadt Arosa Arpeggio Arran Arras Arrigo Arrowtown Arthur Artois Arturo Arundel Arvid Arwen Asbjorn Ascona ' +
  'Ascot Asger Ash Ashbourne Asheville Ashford Asiago Aske Askrigg Asolo Aspen Assens Assisi Aster Asti Astilbe ' +
  'Astra Astrid Asturias Atelier Athlone Atlanta Atoll Atrani Attic Atticus Aubagne Aubenas Aubin Aubretia Aubrey ' +
  'Auckland Audrey Augsburg August Augusta Augustin Aura Auray Aurel Aurelia Aurelio Aurillac Aurora Aurum Austin ' +
  'Autumn Auvergne Auxerre Aveiro Aveline Aventurine Avery Avesta Aviemore Avignon Avila Avio Avocet Avoriaz ' +
  'Avranches Axel Axminster Aylesbury Azalea Azores Azurite Baarn Babette Bacharach Baden Badger Badminton ' +
  'Bakewell Balcony Baldo Balestrand Ballad Ballarat Ballater Ballycastle Balsa Bamberg Bamboo Bamburgh Bampton ' +
  'Banchory Bandol Banff Bangor Bantry Banyan Banyuls Baobab Barbara Barbizon Barfleur Bariloche Barmouth Barn ' +
  'Barnaby Barnes Barnstaple Barth Bartolo Basalt Basel Basil Bassano Basso Bastad Bastia Bastian Bastien Bath ' +
  'Bautzen Bavaria Bay Bayeux Bayfield Bayonne Bayou Bayreuth Beacon Beaconsfield Beata Beatrix Beaucaire ' +
  'Beaufort Beaulieu Beaumaris Beaune Beaver Beck Bedale Beddgelert Beech Begonia Belfast Belfort Belgravia ' +
  'Belinda Bellagio Bellano Belle Bellezza Bellflower Bellinzona Belluno Belsay Belvedere Bembridge Bendigo ' +
  'Benedetta Benedict Benevento Benita Bennington Benno Benoit Berck Bergamo Bergamot Bergell Bergen Bergerac ' +
  'Berit Berkeley Berlin Bern Bernadette Bernard Bernardo Bernkastel Berta Bertil Berto Bertrand Berwick Beryl ' +
  'Besancon Bethune Bettina Betula Beverley Bexley Beziers Bianca Biarritz Bibione Bibury Bideford Biella Bijou ' +
  'Bilbao Biloxi Binche Binz Biot Birch Birger Birgit Birr Birte Bison Bittern Bjork Bjorn Blackthorn Blairgowrie ' +
  'Blaise Blakeney Blanche Blaricum Blarney Blaye Bled Blenheim Blois Bloodstone Bloomsbury Bluebell Bluff Blush ' +
  'Blythe Boathouse Bodmin Bodo Bogense Bogliasco Bohinj Boise Bolero Bologna Bolzano Bondi Bonifacio Bonita Bonn ' +
  'Bonnieux Boppard Boras Bordeaux Boreal Boris Bormes Bormio Bornholm Borough Bosham Boston Bothy Boucle Boulder ' +
  'Boulogne Bourges Bourn Bourne Bournemouth Bovec Bowness Boxwood Bozeman Brac Bracken Bradfield Brae Braemar ' +
  'Braga Bram Bramble Brampton Brancaster Brantome Brass Bratislava Bravura Bray Breckenridge Brecon Breda Breeze ' +
  'Bregenz Breil Bremen Bremerhaven Brenda Brendan Brescia Brest Bretagne Brezza Briancon Brianza Briar Briare ' +
  'Bridge Bridget Bridport Brielle Brienz Brighton Brigitte Brindisi Brio Briony Brisbane Brissago Bristol Brita ' +
  'Brixton Brno Broadstairs Broadway Brockenhurst Brodick Bronwen Bronze Brook Brooke Brooklyn Broom Broome Bror ' +
  'Brouage Bruce Bruges Brume Brunate Brunella Brunnera Bruno Brunswick Bryony Bude Builth Bunratty Bunting ' +
  'Burano Buren Burford Burghausen Burgos Burgundy Burlington Burnham Butte Buttercup Buxton Buzios Buzzard Byron ' +
  'Cabin Cadaques Cadence Cadenza Cadore Caelum Caen Cagliari Cagnes Cahors Cairn Cairns Caitlin Caius Calabria ' +
  'Calais Calcite Calendula Calgary Calista Calla Callander Callian Callum Calma Calvi Calw Camano Cambrai ' +
  'Cambria Cambridge Camden Camelia Camellia Camilla Camille Camillo Camogli Campanula Canazei Canberra Cancale ' +
  'Candela Candice Canelli Cannes Cantabile Cantabria Canterbury Canvas Canyon Caorle Capbreton Cape Capri ' +
  'Capriccio Capua Carcassonne Cardamom Cardiff Cardigan Caribou Carin Carina Carla Carlingford Carlisle Carlo ' +
  'Carlos Carlotta Carlow Carmel Carmen Carnac Carnation Carnelian Carolina Caroline Carpentras Carpinus Carrara ' +
  'Carsten Cartagena Cartmel Casale Cascade Cascais Caserta Cashel Cashmere Casimir Caspar Cassandra Cassia ' +
  'Cassis Cassius Castanea Castellane Castlebar Castleton Castres Catalina Catania Caterina Catmint Cavalese ' +
  'Cavan Cavern Cavtat Cecile Cecilia Cecily Cedar Cedric Celeste Celestial Celestine Celia Celine Cellar Celle ' +
  'Celosia Celso Ceramic Ceret Cerne Cernobbio Cervinia Cervo Cesare Cesena Cesis Chaffinch Chagford Chalcedony ' +
  'Chalet Chalk Chambery Chambord Chambray Chamois Chamomile Chamonix Champery Channel Chantal Chantilly Charcoal ' +
  'Charlbury Charleston Charlotte Chartres Chateau Chatham Chatsworth Chaumont Cheddar Cheetah Chelan Chelsea ' +
  'Cheltenham Chenille Chenonceau Chepstow Cherasco Cherbourg Cherry Chester Chestnut Cheverny Cheyenne Chiara ' +
  'Chiavari Chichester Chicory Chiemsee Chieti Chinchilla Chinon Chioggia Chipping Chiswick Chive Chloe Cholet ' +
  'Chrome Chur Ciel Cielo Cilento Cilla Cillian Cinder Cinnamon Cinzia Ciotat Cirencester Ciro Cirque Cirrus ' +
  'Citrine Cividale Clara Clare Clarice Clarissa Clarkia Claude Claudia Claudio Clematis Clement Clementine ' +
  'Clervaux Clifden Cliff Clifford Clifton Clisson Clonakilty Clonmel Cloud Clove Clovelly Clover Clovis Coast ' +
  'Cobalt Cobh Coburg Cochem Cockermouth Cocon Coda Cody Cogolin Coimbra Colchester Colditz Colette Colin ' +
  'Collioure Colmar Colonia Colonnade Columbine Combe Comet Como Compiegne Comporta Comrie Concarneau Concerto ' +
  'Concord Conegliano Cong Coniston Connemara Conques Conrad Conservatory Constance Contralto Conwy Cookham ' +
  'Copper Coppet Copse Cora Coral Coralie Corallo Cordelia Cordes Corduroy Coreopsis Coretta Corfe Corfu ' +
  'Coriander Corinna Corinne Cork Cormac Cormons Cormorant Cornelius Cornflower Cornus Coronado Corrado Corrie ' +
  'Cortina Cortona Corvara Corylus Cosenza Cosima Cosimo Cosmos Cotinus Cotswold Cottage Cougar Courchevel ' +
  'Courmayeur Courtyard Cove Coverack Cowes Cowslip Crag Crail Cranbrook Crane Crans Cream Creek Crema Cremona ' +
  'Crepe Crescendo Crescent Crest Crete Criccieth Crickhowell Crieff Crispin Crocus Croft Cromarty Cromer Cuenca ' +
  'Culemborg Culross Cuneo Curlew Curtis Cusco Cuxhaven Cyclamen Cypress Cyril Daffodil Dag Dagmar Dagny Daisy ' +
  'Dakota Dale Dalkey Dallas Dalmatia Dalton Damian Damiano Damme Damuls Daniela Dante Daphne Dario Dartmouth ' +
  'Darwin Davide Davos Dawn Dax Deauville Declan Dedham Deer Deidesheim Deirdre Delden Delfina Delft Delia Delmar ' +
  'Delphine Delphinium Delta Denim Denis Denise Denver Derby Desmond Destin Detlef Detmold Deventer Devon Dew ' +
  'Diamond Dianthus Didsbury Diego Dieppe Diest Digne Dijon Dill Dinan Dinant Dinard Dingle Dino Dipper ' +
  'Divertimento Dmitri Doesburg Dogwood Dolce Dolgellau Dolomite Dolomiti Dolphin Dombas Domburg Domenico Domme ' +
  'Donal Donato Donegal Donostia Doolin Dora Dordrecht Doreen Dorian Dorina Dorking Dornbirn Dornoch Dorothea ' +
  'Dorset Douai Douarnenez Douglas Douro Doux Dove Dover Downs Dragor Drammen Dresden Dreux Drizzle Dublin Duetto ' +
  'Duino Duluth Dulwich Dunbar Duncan Dundalk Dundee Dune Dunkeld Dunlin Dunmore Dunoon Dunster Durango Durbuy ' +
  'Durham Durness Durnstein Dusan Dusk Ealing Eamon Eastbourne Eaton Ebeltoft Ebony Echinacea Echternach Eclipse ' +
  'Ecru Edam Edda Eddy Edelweiss Edgar Edgartown Edina Edinburgh Edita Edith Edmund Edoardo Eduardo Edwin Edwina ' +
  'Egersund Egil Egmond Egon Egret Eider Eidfjord Eik Eileen Einar Eino Eira Eisenach Ekenas Elaine Elba Elburg ' +
  'Elder Elderflower Eleanor Elena Elfrida Elgin Eliane Elie Elin Elio Elisabet Elise Eliza Elk Ella Ellen Ellis ' +
  'Ellmau Elm Elmer Elmo Elodie Eloise Elounda Elsa Elsie Elske Eltville Elva Elverum Elvira Ely Ember Embrun ' +
  'Emerald Emeric Emil Emilia Emiliano Emilio Emily Emma Emmeline Emmett Emsworth Encore Engadin Enid Enkoping ' +
  'Enna Ennio Ennis Enrico Entrevaux Enzo Eoin Epernay Epinal Epsom Equinox Erfurt Eric Ericeira Erie Erika Erin ' +
  'Erland Ermina Ermine Ernesto Ernst Eryngium Esben Esbjerg Eskil Esme Espoo Essen Essex Esslingen Estella ' +
  'Estelle Estoril Estuary Etampes Ethel Etoile Eton Etretat Etta Ettore Etude Eucalyptus Eugen Eugene Eugenia ' +
  'Eulalia Euphorbia Eutin Evander Evelina Evelyn Evenley Evenlode Everglade Evergreen Eversley Evesham Evian ' +
  'Evolene Evora Ewan Exeter Exmoor Exmouth Eyam Eze Ezio Faaborg Fabian Fabienne Fabio Fabiola Fabrizio Faenza ' +
  'Fagus Fairhope Falaise Falcon Falkenberg Falmouth Falster Falsterbo Falun Fano Fantasia Farmhouse Farsund ' +
  'Fausto Faversham Fawn Faye Fayence Fecamp Federica Federico Fehmarn Feldkirch Feldspar Felicia Felicity Felipe ' +
  'Felix Fell Felt Feltre Fenella Fenna Fennel Ferdinand Fergus Fermata Fern Fernando Ferrara Feverfew Ffion ' +
  'Fiesole Fife Figeac Filey Filippa Filippo Filly Finale Finch Finn Fintan Fiona Fiore Fiorella Fir Firefly ' +
  'Firenze Fishguard Fiume Fjallbacka Fjell Fjord Flam Flannel Flavia Flavie Flavio Flax Flensburg Fletcher Fleur ' +
  'Flims Flint Flora Florence Florentina Florian Florina Fluorite Foggia Folke Folly Fontenay Forcalquier ' +
  'Foreshore Forli Forte Fortrose Forza Fougeres Fountain Fowey Fox Foxglove Franca Frances Francesca Francis ' +
  'Franco Frank Franz Fraxinus Fredensborg Frederica Fredericia Frederik Fredrik Fredrikstad Freesia Freiberg ' +
  'Freiburg Fresco Fresno Fribourg Frida Frisco Fritz Friuli Frome Frost Fuchsia Fugue Fulda Fulham Fulmar Fuschl ' +
  'Fussen Gable Gael Gaeta Gaetano Gaillac Gairloch Galaxy Gale Galen Galena Galicia Gallery Galloway Galtur ' +
  'Galveston Galway Gandria Gannet Garda Garden Gardenia Gargano Garmisch Garnet Garrett Gascony Gaspard Gassin ' +
  'Gaston Gatlinburg Gaura Gavi Gavin Gavotte Gazebo Gdansk Gecko Geiranger Genevieve Gennaro Genova Geoffrey ' +
  'Georg Georgetown Georgia Georgina Geraldine Geranium Gerard Gerardmer Gerbera Gerda Gerhard Gerlos Gertrude ' +
  'Gervase Getaria Geum Ghent Giacomo Giada Gianluca Gianna Gianni Giardino Gien Giethoorn Gil Gilbert Gilberte ' +
  'Gilda Gill Gilleleje Gina Ginevra Ginger Gingham Ginny Gino Giocoso Gioia Giorgia Giorgio Giovanna Girona ' +
  'Gisela Giselle Giulia Giuliana Giulio Giverny Gjovik Glacier Glade Gladiolus Glamis Gland Glastonbury Glen ' +
  'Glencoe Glendalough Glenfinnan Glengarriff Glimmer Gloria Glow Gmunden Gneiss Godalming Gold Goldcrest ' +
  'Goldfinch Goran Gordes Gordon Gorge Goring Gorizia Gorlitz Gorse Goshawk Goslar Gotha Gotland Gottfried Gouda ' +
  'Grado Graham Gran Granary Grandioso Grange Granite Granna Grant Grantchester Granville Graphite Grasmere ' +
  'Grasse Graz Grazia Grebe Greenport Greenwich Gregor Greifswald Grenaa Grenoble Greta Gretel Grimaud Grimma ' +
  'Grimstad Grindelwald Grotto Grouse Grove Gruissan Gruyeres Gstaad Gualtiero Gubbio Gudrun Guendalina Guido ' +
  'Guildford Guillaume Guillemot Gully Gunilla Gunnar Gunther Gustav Gustrow Gwen Gwendolyn Gypsophila Gypsum ' +
  'Haakon Haapsalu Haarlem Haderslev Hadleigh Halifax Hall Hallstatt Halmstad Halvard Hamburg Hameln Hamilton ' +
  'Hamina Hamish Hamlet Hammerfest Hampstead Hampton Hanalei Hanko Hanne Hannes Hanover Hans Haparanda Harald ' +
  'Harbour Harbourside Hardanger Hare Harlech Harlingen Harlow Harmony Harrier Harriet Harrogate Harrow Harstad ' +
  'Hartland Harvey Haslemere Hastings Hatfield Hattem Hattie Haugesund Hav Haven Havn Hawes Hawk Haworth Hawthorn ' +
  'Hay Haze Hazel Healdsburg Hearth Heath Heather Hector Hedda Hedemora Hedge Hedgehog Hedwig Heidelberg Heidi ' +
  'Heights Heilbronn Heiligendamm Heinz Hekla Helena Helene Helenium Helga Heliotrope Hellebore Hellesylt ' +
  'Helmsley Helmut Heloise Helsingor Hematite Hendrik Henley Henningsvaer Henny Henrietta Henrik Henry Herbert ' +
  'Hereford Herman Heron Herringbone Hessian Hester Hetty Heuchera Heusden Hexham Hibiscus Hickory Hiddensee ' +
  'Highgate Highland Hilario Hilda Hildegard Hillerod Hilo Hindeloopen Hindhead Hirtshals Hobart Hobby Hobro ' +
  'Hoganas Holbaek Holborn Holger Holkham Hollis Hollow Holly Hollyhock Holt Homer Homestead Honeysuckle Honfleur ' +
  'Honiton Honor Honora Hoorn Horace Horizon Hornbaek Hornbeam Horsens Hortense Hossegor Hosta Houffalize ' +
  'Houndstooth Hove Howard Howlite Howth Hubert Hudson Hugo Humbert Hummingbird Hundested Hungerford Hunstanton ' +
  'Husavik Husum Hvar Hyacinth Hydrangea Hyeres Hygge Hyssop Hythe Ian Ibex Ibis Ibiza Ida Idonea Idstein Igls ' +
  'Ignazio Igor Ilaria Ilario Ilex Ilfracombe Ilka Ilkley Ilmenau Ilona Ilse Imatra Imogen Impala Ina Indigo Inga ' +
  'Ingeborg Ingmar Ingrid Ingvar Inka Inlet Innsbruck Interlaken Intermezzo Inveraray Inverness Iolanthe Iolite ' +
  'Iona Ipswich Ira Irene Iridium Iris Iron Ironbridge Ironwood Isabella Isadora Ischgl Ischia Ischl Iseo Isidore ' +
  'Isla Islay Isle Islet Islington Isobel Isola Isolde Istres Istria Ithaca Ivana Ivanka Ivar Iveagh Ivel Ivette ' +
  'Ivinghoe Ivo Ivory Ivrea Ivy Ivybridge Izola Jacaranda Jackson Jacopo Jade Jadeite Jago Janine Jardin Jarl ' +
  'Jarnac Jarno Jarrah Jarvis Jedburgh Jemima Jemma Jena Jenna Jens Jersey Jervis Jesolo Jesper Jessica Jet ' +
  'Jethou Jetty Jevington Joakim Jocelyn Jodie Joensuu Joigny Jokkmokk Jolene Jonkoping Jonquil Jonte Jorgen Jory ' +
  'Josie Jubilee Judith Juglans Jules Julia Julian Juliana Juliet Julius Juneau Juniper Jura Jurgen Jurmala ' +
  'Justine Jute Jutland Kai Kaikoura Kajaani Kalamata Kalmar Kalundborg Kampen Kappeln Kaprun Karasjok Karin Karl ' +
  'Karla Karlshamn Karlskrona Karlstad Kaspar Kasper Kassel Katarina Katja Katrin Kaunas Kaya Kees Kefalonia Keir ' +
  'Keld Kelmscott Kelso Kemi Kendal Kenilworth Kenmare Kenmore Kennebunk Kenneth Kensington Kerry Kersey Kerstin ' +
  'Kerteminde Kester Kestrel Keswick Ketchum Kettlewell Kew Kiel Kieran Kildare Kilian Kilkee Kilkenny Killaloe ' +
  'Killarney Killin Kingfisher Kingsbridge Kingston Kingussie Kinross Kinsale Kinvara Kira Kirkenes Kirkwall ' +
  'Kirsten Kiruna Kite Kittiwake Kitty Kitzbuhel Kivik Kjell Klagenfurt Klaipeda Klampenborg Klara Klaus Klosters ' +
  'Kniphofia Knokke Knoll Knut Knutsford Koala Kobarid Koblenz Koge Kokkola Kolding Koli Kona Kongsberg Konrad ' +
  'Konstanz Koper Korcula Kortrijk Kosice Kotka Kragero Krakow Kranj Krems Kristiansand Kristianstad Kristiansund ' +
  'Kristina Kristof Krk Kufstein Kulmbach Kungalv Kungsbacka Kuopio Kuusamo Kyanite Kyle Kyleakin Kylie Kynance ' +
  'Kyoto Laax Labradorite Lacanau Lace Lacock Ladenburg Lago Lagom Lagoon Laguna Lahaina Lahinch Laholm Lahti ' +
  'Lake Lambert Lambesc Lamium Lamlash Lancaster Landau Landsberg Landshut Landskrona Langeland Langhe Langres ' +
  'Languedoc Lansing Lantana Lantern Lantosque Laois Laon Lapis Lapwing Laramie Larch Larder Laren Largo Largs ' +
  'Larimar Larix Lark Laroche Lars Larvik Laugharne Laura Laurel Lauren Laurent Lauri Laurine Lausanne Laval ' +
  'Lavandou Lavender Lavenham Lavinia Lawn Lawrence Lazio Lazise Lazlo Lea Leamington Leander Lecce Lecco Lech ' +
  'Ledbury Ledge Leeds Leenane Lefkada Legato Leggero Leiden Leif Leipzig Leitrim Leknes Leksand Lemgo Lemur ' +
  'Lemvig Lena Lenk Lennart Lennox Lenox Lento Lenzerheide Leo Leominster Leon Leonard Leonardo Leonie Leonor ' +
  'Leonora Leontine Leopard Leopold Lepidolite Lerici Lerma Leta Letizia Leucate Leuven Levanger Levanto Levee ' +
  'Levico Lewes Lewis Lexington Leysin Liana Liane Liatris Libero Libourne Lichfield Lidia Liege Liesel ' +
  'Lighthouse Liguria Ligustrum Lilian Liliana Lilium Lilja Lille Lillehammer Lillesand Lilou Lily Limburg ' +
  'Limerick Limestone Limoges Limone Limousin Limoux Lincoln Lind Linda Lindau Linden Lindisfarne Lindos Linen ' +
  'Linkoping Linnea Linnet Lintel Linus Linz Lion Lionel Lipari Lisette Lisieux Lismore Liv Livia Livingston ' +
  'Livio Livorno Ljubljana Llama Llandeilo Llandudno Llangollen Lleida Lobelia Locarno Loch Lochaber Loches ' +
  'Lochinver Locronan Lodge Lodi Loen Lofoten Loft Logrono Lohja Lola Lolland Lombardia Lomma Lomond Lonicera ' +
  'Lorelei Lorena Lorenzo Loretta Lorient Loris Lorna Lorraine Losinj Lostwithiel Lothar Lotta Lotte Louisa ' +
  'Louise Lourmarin Lovage Loviisa Lowell Lowestoft Lowland Luana Lubeck Lublin Luca Lucca Luce Lucerne Lucetta ' +
  'Lucia Lucian Luciano Lucie Lucilla Lucinda Lucrezia Ludlow Ludmila Ludovico Ludwig Luella Lugano Lugo Luigi ' +
  'Luisa Lukas Lulea Lulworth Lume Lumen Lumiere Luna Lunar Lund Luneburg Lunel Luneville Lupin Lychnis Lydford ' +
  'Lydia Lyme Lymington Lynmouth Lynton Lynx Lyon Lyric Lys Lysekil Maastricht Mabel Macerata Mackinac Macon ' +
  'Maddalena Madeira Madeleine Madelon Madison Madrigal Mads Maelle Maestoso Maeve Mafalda Magali Magda Maggiore ' +
  'Magna Magnetite Magnolia Magnus Mahogany Maija Mainz Maison Makkum Malachite Malcesine Malcolm Maldon Malibu ' +
  'Malin Mallaig Mallard Mallorca Mallow Malmedy Malmesbury Malmo Malus Malva Malvern Manarola Manatee Manaus ' +
  'Manchester Mandal Manfred Manlio Manoir Manon Manor Manosque Mantel Mantova Maple Maratea Marazion Marble ' +
  'Marburg Marcasite Marcel Marcella Marcelle Marcello Marche Marco Mare Maremma Marfa Margaret Margate ' +
  'Margherita Margit Margot Marguerite Mariager Maribor Mariefred Mariehamn Mariella Marigold Marin Marina Marino ' +
  'Mariposa Marisa Marisol Marit Marius Marjoram Markus Marlborough Marlena Marlene Marlow Marmo Marmot Marostica ' +
  'Marsh Marstrand Marta Marten Martha Martigues Martin Martina Martino Masham Massimo Matera Mathilde Matilda ' +
  'Matilde Matlock Matthias Mattia Maud Maurice Maurizio Mauro Mauve Max Maxim Maxine Mayenne Mayfair Mayo ' +
  'Mayrhofen Mazurka Meadow Meadowsweet Meath Mechelen Meerkat Megeve Meissen Melanie Melbourne Melina Melisande ' +
  'Melissa Melk Melody Melrose Memphis Menaggio Mendel Mendocino Mendoza Menerbes Menorca Menton Merano Mere ' +
  'Merete Merida Merino Merlin Merrick Mersey Meryl Mesa Messina Meteor Metz Mevagissey Mezzo Mia Miami Mica ' +
  'Middelburg Middelfart Midhurst Midnight Mikkel Mikkeli Milan Milano Mildred Miles Mill Millau Millstatt Milo ' +
  'Milos Mimi Mimizan Mimosa Minehead Minho Mink Minna Mint Minuet Mirabel Miranda Mirco Mireille Mirella ' +
  'Mirepoix Mirko Mist Mistral Mittenwald Modena Moena Moffat Moira Molde Molise Molly Monaghan Monarda Moncalvo ' +
  'Mondsee Monferrato Monica Monmouth Montafon Montagna Montalcino Montauk Montclair Monterey Montevideo ' +
  'Montpellier Montreux Montrose Monza Moonbeam Moonlight Moonstone Moorhen Mooring Moose Mora Moraine Moray ' +
  'Morcote Moret Morgan Morgana Morganite Morges Moritz Moritzburg Morlaix Morpeth Mortimer Morus Morwenna Mosaic ' +
  'Moss Motala Motovun Mougins Moulins Mousehole Moustiers Moville Mudgee Muggia Muiden Mulberry Mulhouse Mull ' +
  'Munich Munster Murano Murnau Murren Mykonos Myra Myrtle Mystic Naantali Naarden Nafplio Nairn Namsos Namur ' +
  'Nancy Nando Nanna Nantes Nantucket Napier Napoli Narberth Narbonne Narcissus Narrows Narvik Nashville ' +
  'Nasturtium Natalia Natasha Naumburg Navarra Navy Naxos Nayland Nebula Neige Neive Nell Nella Nelson Nemours ' +
  'Nepeta Nereo Nerina Nervi Ness Nessa Nestor Neuchatel Nevada Neve Nevers Nevio Newbury Newburyport Newlyn ' +
  'Newport Niccolo Nice Nickel Nicola Nicolas Nicole Nicoletta Nicolo Niels Nigella Nightingale Nijmegen Nils ' +
  'Nimbus Nimes Nina Ninette Ninian Niort Nizza Nocturne Noemi Nola Noli Nook Noosa Norbert Nordlingen Norma ' +
  'Normandy Northleach Noto Notodden Notte Notting Notturno Nova Novara Novi Nox Nuage Nuoro Nuthatch Nutmeg ' +
  'Nuvola Nyborg Nykoping Nyon Nyons Oak Oakham Oakland Oaxaca Oban Obertauern Obidos Obsidian Ocelot Ochre ' +
  'Octavio Oda Odda Odense Odette Odile Ogunquit Ojai Okapi Olaf Olbia Olden Oleander Oleg Olga Olinda Oliva ' +
  'Olive Oliver Olivero Olivette Olivia Olivier Olomouc Oloron Olympia Ombre Onda Ondine Onyx Ootmarsum Opal ' +
  'Opatija Oppede Opus Ora Orangery Orazio Orbit Orca Orchard Orchid Orebro Oregano Orford Oriana Oriole Orkney ' +
  'Orla Orlando Orleans Ornans Orsa Orsino Orsola Orta Orthez Ortisei Orvieto Osborne Oscar Oslo Osmium Osprey ' +
  'Ostend Ostersund Ostinato Ostuni Osvald Oswin Otley Otranto Otta Ottar Ottavia Ottavio Ottawa Otter Ottilie ' +
  'Otto Oulu Oundle Outcrop Ovada Ove Overture Oviedo Oxford Oyster Pablo Padova Padstow Paestum Paia Paige ' +
  'Paimpol Painswick Paisley Palazzo Palladium Palm Paloma Pamela Pamiers Pamplona Pansy Panther Pantry Paola ' +
  'Paolo Paraty Parga Parlour Parma Parnu Paros Parsley Parterre Partita Partridge Pasadena Passau Pastel ' +
  'Pastorale Patrick Patrizia Pau Paulina Pauline Pavel Pavia Pavilion Peacock Peak Pearl Pebble Peebles Pelican ' +
  'Pelle Pembroke Penelope Penguin Penrith Penstemon Penzance Peony Pepper Percy Perdita Peregrine Pergine ' +
  'Pergola Peridot Perigord Periwinkle Perla Perle Pernes Perpignan Perros Persicaria Perth Pertuis Perugia ' +
  'Pesaro Pescara Petoskey Petula Petunia Petworth Pewter Pezenas Pforzheim Pheasant Philadelphus Philippa Phlox ' +
  'Phoenix Pia Piacenza Piano Piazza Picardy Picea Pickering Picton Piemonte Pienza Pier Pieris Piero Piers ' +
  'Pietra Pietro Pimlico Pina Pine Pino Pinus Pipit Pippa Piran Pirna Pisa Pistoia Pitea Pitlochry Pittenweem ' +
  'Pittosporum Pizzicato Placerville Plage Plaster Platanus Plateau Platinum Plauen Plockton Plon Plover Plum ' +
  'Plumbago Plymouth Plzen Poitiers Polaris Polignano Polka Polly Polperro Pond Pontaven Pontresina Pony Pool ' +
  'Poplar Poplin Poppy Populus Porcelain Porec Porlock Pornic Porquerolles Porthcawl Porthleven Portico Portland ' +
  'Portloe Portmagee Portmeirion Porto Portofino Portoroz Portpatrick Portree Portrush Porvoo Poschiavo Positano ' +
  'Potentilla Potenza Potsdam Poznan Prades Praesto Praha Prairie Prato Predazzo Prehnite Prelude Prerow ' +
  'Presteigne Presto Prien Primavera Primo Primrose Princeton Priscilla Prism Procida Protea Provence ' +
  'Provincetown Provins Prudence Prunus Ptarmigan Ptuj Puebla Puffin Puglia Pula Pumice Putbus Putney Pyracantha ' +
  'Pyrite Quantock Quarr Quarry Quartet Quartz Quasar Quaver Quay Quayside Quebec Quedlinburg Queenstown Quentin ' +
  'Quercia Quercus Quiberon Quill Quimper Quince Quinta Quintet Quinto Quokka Quorn Raahe Raccoon Radebeul ' +
  'Radiance Radomir Raffia Raimondo Rain Rainbow Rainer Raleigh Ralph Ramatuelle Rambouillet Ramon Ramona ' +
  'Ramsgate Randers Ranunculus Raoul Rapallo Rapids Rapperswil Raseborg Rattan Rattvik Ratzeburg Rauma Ravello ' +
  'Ravenna Rebekka Recanati Recco Redstart Redwing Redwood Reed Reef Reeth Regensburg Regina Reims Reindeer Reine ' +
  'Remich Remy Renata Renato Renee Rennes Reno Renzo Reve Rex Rhapsody Rhenen Rhodes Rhodium Rhodonite Rhona ' +
  'Rhyolite Ria Ribe Ribes Ricardo Riccarda Riccardo Richmond Ridge Riez Riga Rijeka Rikard Rikke Rill Rimini ' +
  'Rinaldo Rino Riomaggiore Ripon Ripple Riquewihr Rise Risor Rita Ritornello Riva Rivage River Rjukan Roald ' +
  'Roberta Roberto Robin Robinia Rocamadour Roccia Rocco Rochefort Rochester Rockport Roderick Rodez Rodrigo ' +
  'Roermond Roland Rolf Rolle Roman Romana Romano Romanza Romeo Romolo Romsey Romy Ronan Ronco Rondo Ronneby ' +
  'Roquebrune Roros Rory Rosa Rosalba Rosalind Rosamund Rosanna Roscoff Rose Roseline Rosella Rosemarkie Rosemary ' +
  'Rosenheim Rosetta Rosie Roskilde Rosslare Rostock Rothbury Rothenburg Rotorua Rotunda Rouen Rougemont ' +
  'Roundstone Roussillon Rovaniemi Rovereto Rovigo Rovinj Rowan Rowena Roxana Royan Rubus Ruby Rudbeckia ' +
  'Rudesheim Rufina Rufus Rugen Ruggero Ruka Rune Rupert Rush Rust Ruthin Rutile Rutland Rydal Ryder Rye Ryedale ' +
  'Ryland Rylstone Saalbach Saalfeld Saanen Saarburg Saas Sabbia Sabina Sable Sabrina Sacha Sacile Saeby Sage ' +
  'Saignon Saintes Salamanca Salento Salerno Salins Salisbury Salix Salon Saltaire Saluzzo Salvia Salzburg ' +
  'Sambucus Samedan Sanary Sand Sanderling Sandnes Sandringham Sandro Sandwich Sanguisorba Sanne Sanremo ' +
  'Santolina Sapphire Sardegna Sarlat Saskia Sassari Saugatuck Saumur Sausalito Savanna Savannah Saverio Savoie ' +
  'Savona Savonlinna Saxony Scabiosa Scarp Scherzo Schist Schleswig Schliersee Schoorl Schull Schwaz Schwerin ' +
  'Scuol Seaford Seagrass Seahouses Seal Searle Seattle Sebastian Sedan Sedbergh Sedge Sedona Sedum Seefeld ' +
  'Segovia Seignosse Seillans Selenite Selfoss Selina Selkirk Sellin Selva Semur Senlis Sens Sepia Seppo Sequoia ' +
  'Serena Serenade Sereno Serfaus Sergei Sergio Serpentine Serre Serval Sestri Sete Sevenoaks Severin Shaftesbury ' +
  'Shale Sherborne Sheringham Shetland Shimmer Shoal Shore Shrewsbury Sibenik Sidalcea Sidmouth Sidonie Siena ' +
  'Sienna Sierra Sierre Sifnos Signe Sigrid Sigtuna Sigulda Sigurd Silas Silene Siljan Silke Silkeborg Sils Silva ' +
  'Silvano Silvaplana Silver Silvia Silvio Simona Simone Simrishamn Sinead Sinfonia Sintra Siobhan Siri Sirmione ' +
  'Sisal Siskin Sisteron Sitges Sixten Skagen Skanor Skelleftea Sketch Skiathos Skibbereen Skien Skimmia Skipton ' +
  'Skive Skog Skopelos Skye Skylark Skylight Slate Sligo Smogen Smoke Snape Sneek Snipe Snowdrop Snowfall ' +
  'Snowflake Sodalite Soderkoping Soelden Soest Sofie Sogndal Soho Soissons Sol Solange Sole Soleil Solothurn ' +
  'Solstice Solva Solvang Solveig Somerset Sommieres Sonata Sonderborg Sonja Sonnet Sopot Soprano Sopron Sorbus ' +
  'Sorcha Soren Sorgues Soria Sorrel Sorrento Sospel Sostenuto Sound Southwell Southwold Spark Sparkle Sparrow ' +
  'Spetses Spey Speyer Spiez Spinel Spiraea Spoleto Spring Spruce Squirrel Stable Staccato Stachys Stade Stag ' +
  'Staithes Stallion Stamford Stanislav Starburst Stardust Starlight Starling Statice Stavanger Stavelot Steel ' +
  'Stefan Stefania Stege Stein Steinkjer Stella Stellan Sten Steppe Stina Stirling Stokesay Stonechat Stonehaven ' +
  'Stord Storm Stornoway Stow Stowe Strait Stralsund Strand Strandhill Strangnas Strasbourg Stratus Straubing ' +
  'Stream Stresa Strobl Stromstad Stryn Stucco Studio Sture Stuttgart Sudbury Suede Suffolk Sulmona Summit ' +
  'Sunbeam Sundown Sundsvall Sunflower Sunrise Sunset Sunshine Sunstone Surrey Susanna Susanne Sussex Suvi ' +
  'Svalbard Svea Sveg Sven Svendborg Svolvaer Swale Swallow Swanage Swansea Sweetpea Swift Sybil Sycamore Sydney ' +
  'Sylt Sylvie Symi Syringa Syros Szeged Tabitha Tacoma Taddeo Tahoe Tallberg Tallinn Tampere Tamsin Tamsyn ' +
  'Tancredi Tango Tanja Tansy Tanzanite Taormina Taos Tapir Tarantella Taranto Tarascon Tarbert Tarbes Tarn ' +
  'Tarquin Tarragona Tartan Tartu Tatiana Taupe Taupo Tavistock Taxco Taxus Tay Teak Teal Teasel Tegernsee ' +
  'Teignmouth Telc Telluride Tempest Tempo Tenby Tende Tenero Tenore Teo Teodor Teodora Teramo Terence Teresa ' +
  'Termoli Tern Terni Terra Terrace Terracotta Terrazzo Tesoro Tess Tessa Tetbury Tewkesbury Texel Thalictrum ' +
  'Thame Thames Thassos Thaxted Thea Theo Thicket Thilo Thisted Thistle Thorn Thorvald Thrush Thun Thunder ' +
  'Thunderbolt Thurso Thyme Tiago Tiarella Tiberio Tiburon Tide Tienen Tiger Tigereye Tilda Tilia Timo Tina ' +
  'Tintagel Tintern Tipperary Tisbury Tisvilde Titanium Tivoli Tiziana Tiziano Tobermory Tobias Toby Toccata Todi ' +
  'Toledo Tomar Tomas Tommaso Tonder Tonia Tonnerre Tonsberg Topaz Topeka Topiary Topsham Toralf Torben Torbole ' +
  'Torekov Torgau Torino Torne Tornio Toronto Torre Torrent Torridon Torsten Tortona Torun Toscana Totnes Toulon ' +
  'Toulouse Touquet Touraine Tourmaline Tournai Tournon Tours Tove Tower Trakai Tralee Trani Travertine ' +
  'Treecreeper Trelleborg Trellis Tremezzo Tremolo Trentino Trento Treviso Trier Trieste Trillium Trim Tring Trio ' +
  'Tristan Trogir Tromso Trondheim Troon Tropea Trosa Troyes Truckee Truro Tubingen Tucson Tulle Tullio Tulsa ' +
  'Tulum Tunbridge Tundra Tungsten Turku Turnstone Turret Tutti Tuva Tweed Twilight Twill Udine Uelzen Uffington ' +
  'Ugo Ulf Ulla Ullapool Ullswater Ulm Ulmus Ulrich Ulverston Ulvik Umber Umberto Umbra Umbria Umea Una Unakite ' +
  'Unda Unity Upland Uppingham Uppsala Upton Urbano Urbino Urquhart Ursa Ursula Usedom Ushuaia Usk Uta Utopia ' +
  'Utrecht Uzes Vaasa Vaclav Vadstena Vail Vaison Valbonne Valborg Valda Vale Valencay Valence Valencia Valensole ' +
  'Valentin Valentina Valeria Valerian Valerio Valkenburg Vallauris Valle Valley Vals Valtellina Valter Vance ' +
  'Vancouver Vanessa Vanilla Vannes Varazze Varberg Vardo Varenna Varese Variscite Vasco Vasteras Vaxjo Veere ' +
  'Vejle Velden Velours Velvet Ven Vence Vendee Venetia Veneto Venezia Venlo Vento Ventura Ventus Vera Veranda ' +
  'Verbena Verbier Vercelli Verde Verden Verdun Verena Verity Vermilion Vernazza Vernon Verona Veronica Verre ' +
  'Versailles Vervain Vetro Vevey Vezelay Via Vianden Viareggio Viborg Vibrato Viburnum Vicenza Vichy Vicky ' +
  'Victor Victoria Vida Vidar Vienne Vieste Vigevano Viggo Vigna Vignale Vigo Vik Vilhelm Villa Villach Village ' +
  'Villars Villefranche Vilma Vilnius Vinca Vincent Vind Vinstra Viola Violet Violetta Virginia Virna Visby Viseu ' +
  'Vita Viterbo Vito Vitre Vittel Vittorio Vivace Vivian Vivienne Vlieland Voile Volendam Volta Volterra Vortex ' +
  'Voss Wachau Wadebridge Wagtail Waldo Wallaby Wallingford Walmer Walnut Walrus Walter Waltz Wanaka Wanda ' +
  'Wantage Warbler Wareham Waren Warnemunde Warren Warth Warwick Wasserburg Watchet Waterford Waxwing Weigela ' +
  'Weimar Weinheim Wellington Wells Wendel Wendover Wengen Werfen Werner Westbury Westerham Westport Wetzlar ' +
  'Wexford Weymouth Wharf Wheatear Whimbrel Whirlwind Whistler Whitby Whitstable Wichita Wicker Wicklow Wiebe ' +
  'Wigeon Wigtown Wilbur Wiley Wilfred Wilhelmina Willa Willem Willow Wilma Wiltshire Wimbledon Wimborne Wimereux ' +
  'Winchcombe Winchester Windermere Windfall Windsor Winifred Winnie Winston Wirksworth Wismar Wisteria Witney ' +
  'Woburn Wold Wolf Wolfgang Wombat Woodbridge Woodlark Woodruff Woodstock Wool Wooler Workum Wren Wroclaw ' +
  'Wroxham Wurzburg Xanthe Xavier Xenia Yale Yannick Yardley Yarm Yarmouth Yarrow Yellowhammer Yeovil Yew Yllas ' +
  'Ylva Yolanda Yorick York Yorkshire Yosemite Youghal Yountville Ysbrand Ysolde Ystad Yucca Yukon Yves Yvetot ' +
  'Yvette Yvonne Zadar Zakopane Zakynthos Zarautz Zealand Zebra Zeist Zelda Zelenka Zell Zeller Zennor Zeno ' +
  'Zephyr Zermatt Zierikzee Zinc Zingst Zinnia Zita Zoagli Zocca Zoe Zofia Zola Zollikon Zoltan Zoppola Zorba Zug ' +
  'Zutphen Zuzana Zwolle'
).split(' ');

// Invented names (user 22-Dec-2026, range-names.js rnInvent) are never offered if they sound like one of these:
// Arabic names, Arabic words, Arab places, religious words, or words rude or unlucky in Arabic (spelling variants
// are folded together, so one spelling of each is enough). To block another, add it here.
const RN_NOT = (
  'Muhammad Ahmad Mahmud Mustafa Ali Umar Uthman Khalid Hassan Hussein Ibrahim Ismail Yusuf Yaqub Musa Isa Idris ' +
  'Adam Nuh Harun Sulaiman Dawud Zakaria Yahya Ilyas Ayyub Hamza Abbas Jafar Tariq Ziad Zaid Zayn Karim Rashid ' +
  'Said Saad Sami Samir Nabil Nadim Nader Nasser Nasir Faisal Fahad Faris Fadi Fuad Majid Malik Amir Anwar Adel ' +
  'Amin Anas Ammar Bilal Badr Basim Bassam Jamal Jamil Jalal Kamal Kamil Hamid Hamad Hamdan Hadi Hani Hisham ' +
  'Haytham Walid Wael Wasim Yasser Imad Qasim Mansour Marwan Mazen Munir Naji Nizar Usama Rami Raed Riyad Salah ' +
  'Saleh Salim Sultan Talal Tamer Tamim Taha Wahid Zaki Zahir Zuhair Shadi Sharif Ghassan Ayman Bashir Bashar ' +
  'Hatem Husam Luay Muhsin Nawaf Rakan Turki Abdullah Abdulrahman Abdel Rayan Ilyas Murad Mukhtar Mamun Rafiq ' +
  'Shakir Siraj Sufyan Tahir Ubaid Yazan Zubair Hakim Halim Latif Lutfi Mahdi Najib Qadir Rahim Rahman Sabir ' +
  'Fatima Aisha Khadija Maryam Zainab Amina Amira Aliya Asma Basma Dina Dalia Farah Fatin Ghada Hala Hana Hanin ' +
  'Hanan Hiba Huda Iman Inas Jamila Jana Jumana Karima Laila Lina Lubna Maha Malak Manal Marwa Muna Nada Nadia ' +
  'Nadine Najwa Nawal Nisrin Nur Nura Rana Rania Randa Rasha Rim Ruba Ruqayya Safa Salma Samar Samira Sana Sara ' +
  'Shaima Suha Sumaya Tasnim Wafa Yara Yasmin Zahra Zeina Rima Lamia Lama Dana Hind Huriya Jawahir Lujain Maysa ' +
  'Aziza Bushra Dua Ghalia Habiba Jannat Latifa Lulwa Majida Nabila Nahla Rabia Raghad Rawan Sabah Sahar Shahd ' +
  'Allah Habib Inshallah Salam Shukran Yalla Marhaba Janna Jinn Sheikh Emir Khalifa Qalam Sabr Dunya Baraka ' +
  'Mecca Makkah Medina Riyadh Dubai Sharjah Ajman Fujairah Doha Muscat Kuwait Bahrain Jeddah Amman Beirut ' +
  'Damascus Baghdad Cairo Basra Mosul Aleppo Sanaa Tunis Rabat Tripoli Quran Islam Muslim Masjid Salat Hajj ' +
  'Umrah Ramadan Eid Imam Mufti Fatwa Halal Haram Kafir Shaitan Iblis Jihad Sunna Shia Sufi Kaaba Mihrab'
).split(' ');
// rude or unlucky: blocked anywhere inside an invented name, not only as the whole name
const RN_RUDE = 'Kus Zib Tiz Khara Sharmuta Manyak Nik Ayr Kalb Hmar Qahba Zamil Mayit Mawt Kafan Qabr Jahannam Nar Sharr'.split(' ');
